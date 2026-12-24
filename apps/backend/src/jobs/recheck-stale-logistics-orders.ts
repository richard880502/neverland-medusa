/**
 * 定期主動重新查詢「還沒到終點狀態」的超商取貨物流單。
 *
 * ## 為什麼需要這支排程
 *
 * 物流單的狀態原本完全依賴綠界被動送來的通知（notify）。官方文件自己說
 * 通知重試「約每 2 小時、每日最多 4 次，從貨態更新日起維持三天」——過了
 * 這個視窗綠界就不會再送。一旦真的漏收一次（網路問題、我們自己的處理曾經
 * 出過錯……），這張物流單就會永遠卡在舊狀態，沒有任何自動的方式能發現、
 * 更不用說修復——管理人員必須自己想到要去後台按「重新查詢狀態」
 * （見 admin/widgets/order-ecpay-logistics.tsx）才會被更新。這支排程是
 * 自動的那一半：定期幫還沒走到終點的物流單問一次，不需要有人先發現異常。
 *
 * ## 為什麼是「還沒到終點狀態」而不是全部
 *
 * 已取貨和退回是這張物流單的最終結果（lib/status-semantics.ts 的
 * isFinalStage），不會再變，重查只是浪費一次 API 呼叫（還可能撞到官方 403
 * 限速）。其他階段（還沒認出階段、已寄出、已到店）都還會往下走，才值得重查。
 *
 * ## 順便把 Medusa 的出貨狀態對一次
 *
 * 查完之後，對同一段時間內的物流單再跑一次
 * workflows/ecpay-logistics/sync-order-fulfillment.ts。平常貨態一更新就會同步，
 * 這裡是補救：當時同步失敗的，最慢 6 小時後會補上。已經一致的訂單不會被動到。
 *
 * ## 為什麼只掃最近一段時間內建立的
 *
 * 跟 expire-ecpay-async-orders.ts 同一個理由：只掃「有可能還沒結束」的
 * 合理時間窗，不是撈整張表。超商取貨逾期未取的規定通常是 7 天，這裡抓
 * 14 天當保守上限——超過這麼久還沒有終點狀態的物流單，代表資料本身有
 * 問題（例如根本沒有真的送出去建單),重查也問不出結果，需要人工檢查，
 * 不該讓排程無限期一直重複查詢下去。
 *
 * ## 為什麼不用擔心呼叫太密被限速
 *
 * 這個商店目前的實際訂單量很小（這次查證時整個資料表只有個位數筆
 * 紀錄），逐筆循序 await 呼叫已經足夠保守；等真的量大到需要顧慮 403
 * 限速，再回頭加節流不遲。
 */

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../modules/ecpay-logistics"
import {
  hasLeftSeller,
  isFinalStage,
} from "../modules/ecpay-logistics/lib/status-semantics"
import type { LogisticsSemanticStage } from "../modules/ecpay-logistics/lib/status-semantics"
import type EcpayLogisticsModuleService from "../modules/ecpay-logistics/service"
import { queryLogisticsStatusWorkflow } from "../workflows/ecpay-logistics/query-logistics-status"
import { syncOrderFulfillmentWorkflow } from "../workflows/ecpay-logistics/sync-order-fulfillment"

const LOOKBACK_DAYS = 14

type LogisticsOrderRow = {
  id: string
  merchant_trade_no: string
  all_pay_logistics_id: string | null
  order_id: string | null
  semantic_stage: LogisticsSemanticStage | null
  canceled_at: Date | string | null
  created_at: Date | string
}

export default async function recheckStaleLogisticsOrdersJob(
  container: MedusaContainer
) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  const cutoff = new Date(Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000)

  // 不依賴自動產生的 list 方法是否支援 $gte/$in 這類運算子（沒有在這個
  // 模組驗證過)，改成先撈全部、記憶體裡篩選——這個商店的訂單量目前很小，
  // 篩選成本可以忽略，篩選邏輯也因此不用去賭運算子語意猜不猜得對。
  const listRecent = async () =>
    (
      (await service.listEcpayLogisticsOrders(
        {}
      )) as unknown as LogisticsOrderRow[]
    ).filter(
      (order) =>
        // 已取消的物流單（見 workflows/ecpay-logistics/cancel-logistics-order.ts）
        // 狀態不會再變，不用再查。
        !order.canceled_at &&
        new Date(order.created_at).getTime() >= cutoff.getTime()
    )

  const candidates = (await listRecent()).filter(
    (order) => !isFinalStage(order.semantic_stage)
  )

  let advancedCount = 0
  let unchangedCount = 0
  let failedCount = 0

  for (const order of candidates) {
    try {
      const { result } = await queryLogisticsStatusWorkflow(container).run({
        input: {
          merchantTradeNo: order.merchant_trade_no,
          allPayLogisticsId: order.all_pay_logistics_id ?? undefined,
        },
      })

      if (!result.success) {
        logger.warn(
          `[ecpay-logistics-recheck] 查詢失敗，本輪跳過、下次再試：` +
            `merchant_trade_no=${order.merchant_trade_no}｜原因=${result.message}`
        )
        failedCount++
        continue
      }

      if (result.advanced) {
        advancedCount++
      } else {
        unchangedCount++
      }
    } catch (error) {
      logger.error(
        `[ecpay-logistics-recheck] 查詢時發生例外，本輪跳過、下次再試：` +
          `merchant_trade_no=${order.merchant_trade_no}｜錯誤=${
            error instanceof Error ? error.message : String(error)
          }`
      )
      failedCount++
    }
  }

  // 重新讀一次：上面的查詢可能剛把階段往前推
  let syncedCount = 0
  let syncFailedCount = 0

  for (const order of await listRecent()) {
    if (!order.order_id || !hasLeftSeller(order.semantic_stage)) {
      continue
    }
    try {
      const { result } = await syncOrderFulfillmentWorkflow(container).run({
        input: { logisticsOrderId: order.id },
      })
      if (result.status === "failed") {
        syncFailedCount++
      } else if (result.fulfilled || result.shipped || result.delivered) {
        syncedCount++
      }
    } catch (error) {
      logger.error(
        `[ecpay-logistics-recheck] 同步出貨狀態時發生例外：` +
          `merchant_trade_no=${order.merchant_trade_no}｜錯誤=${
            error instanceof Error ? error.message : String(error)
          }`
      )
      syncFailedCount++
    }
  }

  logger.info(
    `[ecpay-logistics-recheck] 本輪執行完畢：候選=${candidates.length}｜` +
      `狀態有更新=${advancedCount}｜狀態無變化=${unchangedCount}｜查詢失敗=${failedCount}｜` +
      `補上出貨狀態=${syncedCount}｜出貨狀態同步失敗=${syncFailedCount}`
  )
}

export const config = {
  name: "recheck-stale-ecpay-logistics-orders",
  // 每 6 小時一次——夠即時（不會讓客人等太久才看到最新狀態），
  // 又不會頻繁到有限速疑慮（見檔案開頭的說明，這個商店訂單量目前很小）。
  schedule: "0 */6 * * *",
}
