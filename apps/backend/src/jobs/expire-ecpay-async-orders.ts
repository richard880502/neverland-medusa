/**
 * 逾期自動取消：ATM／CVS／超商條碼訂單過了繳費期限還沒付款，就取消訂單、
 * 把庫存放回去。
 *
 * ## 為什麼要對齊繳費期限本身，不是另外訂一個較短的時間
 *
 * 綠界官方文件（`~/.claude/skills/ecpay/guides/10-cart-plugins.md`
 * 的 WooCommerce 疑難排解章節）明確警告過：取消的時間點要對齊繳費期限
 * 本身（例：ATM 3 天就等 3 天），設太短會把客人還在期限內、之後真的去
 * 繳了費的訂單提前取消掉——這裡直接用每筆訂單自己的
 * `data.ecpay_payment_info.expire_date`（結帳當下就依當時的後台設定
 * 算好、寫死在這筆 session 上，不是排程執行當下重新讀設定），不是另外
 * 自訂一個全域的短時間。
 *
 * ## 為什麼取消前要先問綠界一次（QueryTradeInfo）
 *
 * `ReturnURL` 回呼可能遺失或延遲（見 guides/21-webhook-events-reference.md
 * 對回呼重試上限與補查機制的說明）。若本地紀錄顯示「還沒付款」就直接取消，
 * 有可能是回呼還沒到、客人其實已經付款——這裡在取消前一定會呼叫
 * QueryTradeInfo 主動確認，查詢失敗或結果不明確就跳過（等下一輪排程再試，
 * 絕不能在不確定的情況下取消）。若查詢結果顯示其實已經付款（回呼真的遺失
 * 過），會補跑一次授權流程，而不是照樣取消一筆已經收到錢的訂單。
 */

import type { IPaymentModuleService, Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  authorizePaymentSessionForOrderWorkflow,
  cancelOrderWorkflow,
  updateOrderWorkflow,
} from "@medusajs/medusa/core-flows"

import { NEVERLAND_SETTINGS } from "../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../modules/neverland-settings/service"
import { parseExpireDate } from "../modules/ecpay-payment/lib/expire-date"
import { queryTradeInfo } from "../modules/ecpay-payment/lib/query-trade-info"
import { getOrderIdForSessionWorkflow } from "../workflows/ecpay/get-order-id-for-session"

const ECPAY_PROVIDER_ID = "pp_ecpay_ecpay"

/**
 * 只掃「有可能還沒過期」的合理時間窗，不是撈整張 payment_session 資料表——
 * 綠界最長的繳費期限是 ATM 60 天，這裡抓 65 天當保守上限，足夠涵蓋所有
 * 已知的付款方式，又不會隨著商店營運時間無限增長掃描範圍。
 */
const LOOKBACK_DAYS = 65

type EcpayPaymentInfoData = {
  method?: string
  expire_date?: string
}

export default async function expireEcpayAsyncOrdersJob(container: MedusaContainer) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

  let ecpaySettings: Record<string, unknown> = {}
  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    ecpaySettings = await settings.getGroup("ecpay")
  } catch (error) {
    logger.warn(
      `[ecpay-expire-job] 讀取後台設定失敗，改用環境變數：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  const merchantId =
    (typeof ecpaySettings.merchant_id === "string" && ecpaySettings.merchant_id) ||
    process.env.ECPAY_MERCHANT_ID
  const hashKey =
    (typeof ecpaySettings.hash_key === "string" && ecpaySettings.hash_key) ||
    process.env.ECPAY_HASH_KEY
  const hashIv =
    (typeof ecpaySettings.hash_iv === "string" && ecpaySettings.hash_iv) ||
    process.env.ECPAY_HASH_IV
  const environment =
    ((typeof ecpaySettings.environment === "string" && ecpaySettings.environment) ||
      process.env.ECPAY_ENVIRONMENT) === "production"
      ? "production"
      : "stage"

  if (!merchantId || !hashKey || !hashIv) {
    logger.error(
      "[ecpay-expire-job] 綠界設定不完整（缺 merchant_id/hash_key/hash_iv），本輪排程略過。"
    )
    return
  }

  const sessions = await paymentModule.listPaymentSessions({
    provider_id: ECPAY_PROVIDER_ID,
    created_at: {
      $gte: new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    },
  })

  const now = new Date()
  let expiredCount = 0
  let canceledCount = 0
  let reconciledCount = 0
  let skippedCount = 0

  for (const session of sessions) {
    const data = (session.data ?? {}) as Record<string, unknown>

    if (data.paid === true) {
      continue
    }

    const paymentInfo = data.ecpay_payment_info as EcpayPaymentInfoData | undefined
    const expireDateRaw = paymentInfo?.expire_date

    if (!paymentInfo || !expireDateRaw) {
      // 還沒取號成功（或還沒寫入繳費資訊），不是這支排程要處理的對象。
      continue
    }

    const expireDate = parseExpireDate(expireDateRaw)

    if (!expireDate) {
      logger.warn(
        `[ecpay-expire-job] 繳費期限格式無法解析，略過：session=${session.id}｜` +
          `expire_date=${expireDateRaw}`
      )
      continue
    }

    if (expireDate.getTime() >= now.getTime()) {
      // 還在期限內，不是這支排程的對象。
      continue
    }

    expiredCount++

    const merchantTradeNo = data.ecpay_merchant_trade_no as string | undefined

    if (!merchantTradeNo) {
      logger.error(
        `[ecpay-expire-job] 已過期但找不到 MerchantTradeNo，無法向綠界查詢，需人工處理！` +
          `session=${session.id}`
      )
      skippedCount++
      continue
    }

    // 先問綠界一次「這筆真的沒付嗎」，查詢失敗或不明確一律跳過、等下一輪。
    const queryResult = await queryTradeInfo(merchantTradeNo, {
      merchantId,
      hashKey,
      hashIv,
      environment,
    })

    if (!queryResult.ok) {
      logger.warn(
        `[ecpay-expire-job] QueryTradeInfo 查詢失敗，本輪跳過、下次再試：` +
          `session=${session.id}｜MerchantTradeNo=${merchantTradeNo}｜原因=${queryResult.reason}`
      )
      skippedCount++
      continue
    }

    const { result: orderLookup } = await getOrderIdForSessionWorkflow(container).run({
      input: { sessionId: session.id },
    })

    if (!orderLookup.orderId) {
      // 提早建立訂單那一步失敗過（見 callback route.ts 的錯誤處理），
      // 這裡沒有訂單可以取消，記錄下來人工檢查。
      logger.error(
        `[ecpay-expire-job] 已過期且未付款，但找不到對應訂單（可能提早建立訂單那步失敗過），需人工處理！` +
          `session=${session.id}｜MerchantTradeNo=${merchantTradeNo}`
      )
      skippedCount++
      continue
    }

    if (queryResult.tradeStatus === "1") {
      // 綠界說其實已經付款——回呼大概率遺失了。補跑一次授權流程，
      // 不是照樣取消一筆已經收到錢的訂單。
      logger.warn(
        `[ecpay-expire-job] 本地紀錄未付款，但 QueryTradeInfo 顯示已付款，回呼可能遺失，補跑授權：` +
          `session=${session.id}｜order=${orderLookup.orderId}｜MerchantTradeNo=${merchantTradeNo}`
      )

      await paymentModule.updatePaymentSession({
        id: session.id,
        amount: session.amount,
        currency_code: "twd",
        data: { ...data, paid: true, ecpay_reconciled_at: now.toISOString() },
      })

      await authorizePaymentSessionForOrderWorkflow(container).run({
        input: { payment_session_id: session.id },
      })

      reconciledCount++
      continue
    }

    // 確認過綠界也認為還沒付款，而且已經過了繳費期限——取消訂單、放回庫存。
    await updateOrderWorkflow(container).run({
      input: {
        id: orderLookup.orderId,
        user_id: "system:ecpay-expire-job",
        metadata: { nvmd_cancel_reason: "ecpay_async_expired" },
      },
    })

    await cancelOrderWorkflow(container).run({
      input: {
        order_id: orderLookup.orderId,
        canceled_by: "system:ecpay-expire-job",
      },
    })

    logger.info(
      `[ecpay-expire-job] 已取消逾期未付款訂單：order=${orderLookup.orderId}｜` +
        `session=${session.id}｜MerchantTradeNo=${merchantTradeNo}｜` +
        `方式=${paymentInfo.method ?? "-"}｜繳費期限=${expireDateRaw}`
    )
    canceledCount++
  }

  logger.info(
    `[ecpay-expire-job] 本輪執行完畢：掃描=${sessions.length}｜過期候選=${expiredCount}｜` +
      `已取消=${canceledCount}｜補跑授權（回呼遺失)=${reconciledCount}｜略過=${skippedCount}`
  )
}

export const config = {
  name: "expire-ecpay-async-orders",
  schedule: "0 * * * *",
}
