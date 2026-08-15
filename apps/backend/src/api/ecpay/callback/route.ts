/**
 * 綠界 ECPay ReturnURL 回呼端點（伺服器對伺服器）。
 *
 * 這是付款結果的唯一權威來源 -- 消費者瀏覽器導回的 OrderResultURL 只是 UX，
 * 不能用來認定付款成功（客人可能付完款就關掉分頁，也可能有人偽造導回網址）。
 *
 * ## 為什麼不用 Medusa 內建的 /hooks/payment/{provider}
 *
 * 內建端點有三個地方不符合綠界的規格：
 *   1. 它回應空的 200，但綠界要求回應內容必須是純文字 `1|OK`，
 *      收不到就會每 5-15 分鐘重試（每日最多 4 次）-> 重複處理訂單
 *   2. 它把事件丟到 event bus 並延遲 5 秒才處理，我們無法在回應前確認已受理
 *   3. 它不驗證 CheckMacValue -- 而這個端點是公開的，任何人都能 POST
 *      一組「付款成功」的假資料進來
 *
 * 所以自己寫一個：先驗簽 -> 立刻回 `1|OK` -> 再觸發 Medusa 的付款流程。
 *
 * ## 這個端點同時收兩種通知
 *
 * ATM／超商條碼是非同步付款，綠界會分兩次通知：
 *   1. **取號通知**（PaymentInfoURL，RtnCode=2 或 10100073）——
 *      客人拿到虛擬帳號／繳費條碼，但**還沒付錢**。只把繳費資訊寫進 session，
 *      維持 pending，不建立訂單。
 *   2. **付款完成通知**（ReturnURL，RtnCode=1）—— 這時才 authorize 並建立訂單。
 *
 * 我們把 PaymentInfoURL 也指向這個端點（見 lib/ecpay-aio.ts 的 buildCheckoutParams），
 * 由 parseCallback 依 RtnCode 分流。兩種通知都會驗 CheckMacValue，也都是冪等的。
 * 信用卡不受影響：它只會走 RtnCode=1 那條路，行為與原本完全相同。
 *
 * ## 驗簽失敗為什麼還是回 1|OK
 *
 * 這是綠界官方建議的做法（見官方 Skill guides/01-payment-aio.md）：
 * 回 `1|OK` 只是告訴綠界「別再重試了」，我們並不會執行任何業務邏輯，
 * 而是記錄錯誤。若回非 1|OK，綠界會持續重試同一筆偽造請求，反而更糟。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, PaymentActions } from "@medusajs/framework/utils"
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows"

import {
  ECPAY_CALLBACK_ACK,
  parseCallback,
} from "../../../modules/ecpay-payment/lib/ecpay-aio"
import { NEVERLAND_SETTINGS } from "../../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../../modules/neverland-settings/service"
import { recordEcpayPaymentInfoWorkflow } from "../../../workflows/ecpay/record-payment-info"
import { recordEcpayPaymentResultWorkflow } from "../../../workflows/ecpay/record-payment-result"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  // 綠界送的是 application/x-www-form-urlencoded
  const payload = (req.body ?? {}) as Record<string, string>

  // 金鑰以後台設定為優先、環境變數為回退 —— 必須跟 provider 產生付款參數時
  // 用的是同一組，否則後台換過金鑰之後所有回呼都會被誤判為偽造。
  let stored: Record<string, unknown> = {}
  try {
    const settings =
      req.scope.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    stored = await settings.getGroup("ecpay")
  } catch (error) {
    logger.warn(
      `[ecpay] 回呼讀取後台設定失敗，改用環境變數：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  const hashKey =
    (typeof stored.hash_key === "string" && stored.hash_key) ||
    process.env.ECPAY_HASH_KEY
  const hashIv =
    (typeof stored.hash_iv === "string" && stored.hash_iv) ||
    process.env.ECPAY_HASH_IV

  if (!hashKey || !hashIv) {
    logger.error(
      "[ecpay] 回呼無法處理：後台設定與 ECPAY_HASH_KEY / ECPAY_HASH_IV 環境變數都沒有金鑰"
    )
    res.set("Content-Type", "text/plain").send(ECPAY_CALLBACK_ACK)
    return
  }

  const parsed = parseCallback(payload, { hashKey, hashIv })

  // 先回應綠界，避免我們這邊處理較慢導致綠界判定逾時而重送。
  // 綠界只看回應內容是不是 1|OK，不看我們後續處理的結果。
  res.set("Content-Type", "text/plain").send(ECPAY_CALLBACK_ACK)

  if (!parsed.valid) {
    logger.error(
      `[ecpay] 回呼驗簽失敗，已忽略（可能是偽造請求）：${parsed.reason}｜` +
        `MerchantTradeNo=${parsed.merchantTradeNo}`
    )
    return
  }

  const sessionId = parsed.medusaSessionId

  if (!sessionId?.startsWith("payses_")) {
    logger.error(
      `[ecpay] 回呼的 CustomField1 不是有效的 payment session id（收到 "${sessionId ?? ""}"），` +
        `無法對應訂單。MerchantTradeNo=${parsed.merchantTradeNo}`
    )
    return
  }

  // 取號通知：客人拿到虛擬帳號／條碼，但還沒付錢。
  // 只把繳費資訊寫進 session（維持 pending），**不**觸發 processPaymentWorkflow ——
  // 否則會變成「還沒收到錢就成立訂單」。
  if (parsed.outcome === "payment_info" && parsed.paymentInfo) {
    const paymentInfo = parsed.paymentInfo

    try {
      const { result } = await recordEcpayPaymentInfoWorkflow(req.scope).run({
        input: {
          sessionId,
          merchantTradeNo: parsed.merchantTradeNo,
          ecpayTradeNo: parsed.ecpayTradeNo,
          rtnCode: parsed.rtnCode,
          rtnMsg: parsed.rtnMsg,
          amount: parsed.amount,
          paymentInfo,
        },
      })

      if (result.skipped) {
        logger.info(
          `[ecpay] 取號通知已略過：${result.reason}｜session=${sessionId}｜` +
            `MerchantTradeNo=${parsed.merchantTradeNo}`
        )
        return
      }

      logger.info(
        `[ecpay] 取號完成（尚未付款）：session=${sessionId}｜` +
          `方式=${paymentInfo.method}｜` +
          `綠界訂單=${parsed.ecpayTradeNo ?? "-"}｜NT$${parsed.amount}｜` +
          `繳費期限=${paymentInfo.expireDate ?? "-"}`
      )
    } catch (error) {
      // 已回過 1|OK，綠界不會再重試。客人拿不到繳費資訊就等於這筆訂單會逾期，
      // 所以記成 error 並附上足以人工補發的識別碼。
      logger.error(
        "[ecpay] 取號成功但寫入 Medusa 失敗，客人可能看不到繳費資訊，需人工處理！" +
          `session=${sessionId}｜綠界訂單=${parsed.ecpayTradeNo ?? "-"}｜` +
          `MerchantTradeNo=${parsed.merchantTradeNo}｜` +
          `錯誤=${describeError(error)}`
      )
    }

    return
  }

  try {
    // 順序很重要：必須先把付款結果寫回 payment session，才能觸發下一個 workflow。
    // 原因見 record-payment-result.ts 的說明。
    await recordEcpayPaymentResultWorkflow(req.scope).run({
      input: {
        sessionId,
        amount: parsed.amount,
        paid: parsed.paid,
        ecpayTradeNo: parsed.ecpayTradeNo,
        merchantTradeNo: parsed.merchantTradeNo,
        rtnCode: parsed.rtnCode,
        rtnMsg: parsed.rtnMsg,
        paidAt: payload.PaymentDate,
        paymentType: payload.PaymentType,
      },
    })

    // processPaymentWorkflow 會依 action：
    //   AUTHORIZED -> 標記 session 已授權，並自動把對應購物車轉成訂單
    //                 （@medusajs/core-flows 的 completeCartAfterPaymentStep）
    //   FAILED     -> 標記付款失敗
    //
    // 綠界重送同一筆回呼時，這個 workflow 對已完成的購物車是安全的：
    // 它查到 order 已存在就不會再建一次（見 core-flows process-payment 的
    // "cart-order-query" 條件判斷）。
    await processPaymentWorkflow(req.scope).run({
      input: {
        action: parsed.paid ? PaymentActions.AUTHORIZED : PaymentActions.FAILED,
        data: { session_id: sessionId, amount: parsed.amount },
      },
    })

    logger.info(
      `[ecpay] 回呼處理完成：${parsed.paid ? "付款成功" : "付款失敗"}｜` +
        `session=${sessionId}｜綠界訂單=${parsed.ecpayTradeNo ?? "-"}｜NT$${parsed.amount}`
    )
  } catch (error) {
    // 已經回過 1|OK 了，這裡只能記錄。綠界不會再重試，所以這種失敗需要人工補救 --
    // 因此刻意記成 error 等級並附上足以人工對帳的所有識別碼。
    //
    // Medusa 的 workflow 失敗時丟出的不一定是 Error 實例（可能是含 errors 陣列的
    // 物件），直接字串化會得到無用的 "[object Object]"，所以要逐層拆開。
    logger.error(
      "[ecpay] 付款已成功但 Medusa 端處理失敗，需人工檢查！" +
        `session=${sessionId}｜綠界訂單=${parsed.ecpayTradeNo}｜` +
        `MerchantTradeNo=${parsed.merchantTradeNo}｜NT$${parsed.amount}｜` +
        `錯誤=${describeError(error)}`
    )
  }
}

/**
 * 把任何形狀的錯誤轉成可讀的一行字。
 *
 * 需要這個是因為 Medusa workflow 失敗時丟出的常常不是 Error 實例，
 * 而是 `{ errors: [{ error }] }` 這類結構，用 String() 只會得到 "[object Object]"，
 * 對半夜要人工對帳的人完全沒有幫助。
 */
function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  if (error && typeof error === "object") {
    const withErrors = error as { errors?: Array<{ error?: unknown; message?: string }> }

    if (Array.isArray(withErrors.errors) && withErrors.errors.length) {
      return withErrors.errors
        .map((entry) => {
          const inner = entry?.error
          if (inner instanceof Error) return inner.message
          if (typeof entry?.message === "string") return entry.message
          return JSON.stringify(inner ?? entry)
        })
        .join("; ")
    }

    try {
      return JSON.stringify(error)
    } catch {
      return Object.prototype.toString.call(error)
    }
  }

  return String(error)
}

/** 綠界只會用 POST 呼叫；GET 回一個提示，方便人工確認端點是否可達。 */
export const GET = async (
  _req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  res
    .set("Content-Type", "text/plain")
    .send("ECPay callback endpoint is reachable. ECPay will POST here.")
}
