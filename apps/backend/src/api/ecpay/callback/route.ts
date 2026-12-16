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
 * ATM／CVS／超商條碼是非同步付款，綠界會分兩次通知：
 *   1. **取號通知**（PaymentInfoURL，RtnCode=2 或 10100073）——
 *      客人拿到虛擬帳號／繳費代碼／條碼，但**還沒付錢**。把繳費資訊寫進
 *      session 之後，會提早觸發一次 processPaymentWorkflow 把訂單建立起來
 *      （session 狀態是 pending_authorization，見 service.ts 的
 *      authorizePayment()）——訂單顯示「待付款」，讓後台看得到進度，但還
 *      不算真正成立，客人也還沒收到「訂單確認」信（改收「請完成付款」信，
 *      見 subscribers/order-placed.ts）。
 *   2. **付款完成通知**（ReturnURL，RtnCode=1）—— 這時才是真的收到錢。
 *      收斂邏輯（訂單已存在／不存在、補請款、建物流單、同步 ERP、補寄
 *      「付款完成」信）在 workflows/ecpay/settle-payment.ts：回呼（API 進程）
 *      與補查任務（worker 進程）共用同一支，並用同一把鎖避開同時抵達的
 *      重複通知。
 *
 * ## 為什麼授權成功後還要手動呼叫 capturePaymentWorkflow
 *
 * 綠界不管哪種付款方式，ReturnURL 收到 RtnCode=1 就代表錢已經確定收到，
 * 沒有另外的「請款」動作可以呼叫（見 ecpay-payment/service.ts 的
 * capturePayment()——直接回報成功，不會打綠界的任何 API）。但 Medusa 把
 * 「授權（authorized）」跟「請款（captured）」當成兩個獨立狀態，授權完
 * 不會自動請款——這是實際在 staging 用真的 ATM 結帳＋模擬付款回呼測出來
 * 的：訂單一直卡在「已授權、待請款」，後台「已付款總額」永遠顯示 $0，
 * 不能拿來對帳。所以這裡在授權成功之後，緊接著手動呼叫
 * capturePaymentWorkflow 補上請款這一步（provider 端本來就是安全的
 * no-op，不會真的再打一次綠界 API）。
 *
 * 請款失敗不影響付款本身的正確性（Payment 記錄跟 payment_status 都已經
 * 對了），只是後台的「已付款總額」統計數字會不準——所以失敗只記錄成
 * error，不影響回呼本身回報成功。
 *
 * ## 為什麼付款完成後還要嘗試建立真實物流單
 *
 * 客人結帳選超商取貨時，選店資訊（門市代碼等）在選店當下就已經寫進
 * cart.metadata（見 ecpay-logistics/lib/callbacks.ts 的 CART_METADATA_KEY），
 * 訂單成立時會原封不動帶進 order.metadata（已直接讀過
 * @medusajs/core-flows 的 complete-cart.js 確認 createOrdersStep 的輸入
 * 包含 metadata: cart.metadata）。但綠界的物流建單 API（/Express/Create）
 * 要收運費，太早建（客人都還沒付款）會產生一張沒人付錢的物流單；所以要
 * 等到這裡——付款真的完成的這一刻——才是觸發建單的正確時機。
 *
 * 建單失敗不影響付款本身：連不到綠界會自動重試，被綠界拒絕則通知店家處理，
 * 見 workflows/ecpay-logistics/create-logistics-for-order.ts。
 *
 * 我們把 PaymentInfoURL 也指向這個端點（見 lib/ecpay-aio.ts 的 buildCheckoutParams），
 * 由 parseCallback 依 RtnCode 分流。兩種通知都會驗 CheckMacValue，也都是冪等的。
 * 信用卡不受影響：它只會走 RtnCode=1 那條路，直接建立+授權訂單，行為與
 * 原本完全相同。
 *
 * ## 驗簽失敗為什麼還是回 1|OK
 *
 * 這是綠界官方建議的做法（見官方 Skill guides/01-payment-aio.md）：
 * 回 `1|OK` 只是告訴綠界「別再重試了」，我們並不會執行任何業務邏輯，
 * 而是記錄錯誤。若回非 1|OK，綠界會持續重試同一筆偽造請求，反而更糟。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IPaymentModuleService } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  PaymentActions,
} from "@medusajs/framework/utils"
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows"

import {
  ECPAY_CALLBACK_ACK,
  parseCallback,
} from "../../../modules/ecpay-payment/lib/ecpay-aio"
import { NEVERLAND_SETTINGS } from "../../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../../modules/neverland-settings/service"
import { recordEcpayPaymentInfoWorkflow } from "../../../workflows/ecpay/record-payment-info"
import { recordEcpayPaymentResultWorkflow } from "../../../workflows/ecpay/record-payment-result"
import { settleEcpayPayment } from "../../../workflows/ecpay/settle-payment"
import { describeError } from "../../../lib/describe-error"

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
  // 先把繳費資訊寫進 session，接著觸發 processPaymentWorkflow 提早把購物車
  // 轉成訂單（session 這時候的狀態是 pending_authorization，見
  // service.ts 的 authorizePayment()——Medusa 核心視為「可處理」，會建立
  // 訂單但不會建立 Payment 記錄，後台因此看得到「待付款」的訂單，不用等
  // 真正付款完成才知道有這筆單）。真正付款完成的判斷完全不受影響，
  // 還是只看下面 `parsed.paid` 那個分支。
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
      return
    }

    try {
      // 綠界重送同一筆取號通知（5-15 分鐘一次）對這個呼叫是安全的：
      // 訂單一旦建立過，processPaymentWorkflow 會查到 order 已存在而跳過
      // 重複建立（見 @medusajs/core-flows 的 process-payment.js）。
      await processPaymentWorkflow(req.scope).run({
        input: {
          action: PaymentActions.AUTHORIZED,
          data: { session_id: sessionId, amount: parsed.amount },
        },
      })

      logger.info(
        `[ecpay] 待付款訂單已提早建立：session=${sessionId}｜` +
          `方式=${paymentInfo.method}｜MerchantTradeNo=${parsed.merchantTradeNo}`
      )
    } catch (error) {
      // 訂單建立失敗不影響客人手上的繳費資訊（已經寫進 session），只是後台
      // 會晚一點才看到這筆單——記錄下來，之後真正付款完成的回呼會再觸發
      // 一次 processPaymentWorkflow，屆時仍有機會補建立。
      logger.error(
        "[ecpay] 取號成功但提早建立訂單失敗，需人工檢查！" +
          `session=${sessionId}｜MerchantTradeNo=${parsed.merchantTradeNo}｜` +
          `錯誤=${describeError(error)}`
      )
    }

    return
  }

  // 付款失敗（RtnCode 不是 1）：先把結果寫進 session，再標記付款失敗。
  // 但綠界有可能在「付款成功」之後又重送一封延遲送達的失敗通知，這時 session
  // 已經是已付款，照樣寫入會把已成立的訂單標成失敗——直接忽略。
  if (!parsed.paid) {
    const paymentModule = req.scope.resolve<IPaymentModuleService>(
      Modules.PAYMENT
    )
    const session = await paymentModule
      .retrievePaymentSession(sessionId)
      .catch(() => null)

    if (session?.data?.paid === true) {
      logger.warn(
        `[ecpay] 已付款的 session 收到失敗通知，已忽略：session=${sessionId}｜` +
          `MerchantTradeNo=${parsed.merchantTradeNo}｜RtnCode=${parsed.rtnCode}`
      )
      return
    }

    try {
      await recordEcpayPaymentResultWorkflow(req.scope).run({
        input: {
          sessionId,
          amount: parsed.amount,
          paid: false,
          ecpayTradeNo: parsed.ecpayTradeNo,
          merchantTradeNo: parsed.merchantTradeNo,
          rtnCode: parsed.rtnCode,
          rtnMsg: parsed.rtnMsg,
          paidAt: payload.PaymentDate,
          paymentType: payload.PaymentType,
        },
      })

      await processPaymentWorkflow(req.scope).run({
        input: {
          action: PaymentActions.FAILED,
          data: { session_id: sessionId, amount: parsed.amount },
        },
      })

      logger.info(
        `[ecpay] 回呼處理完成：付款失敗｜session=${sessionId}｜` +
          `綠界訂單=${parsed.ecpayTradeNo ?? "-"}｜NT$${parsed.amount}`
      )
    } catch (error) {
      // 已經回過 1|OK，綠界不會再重試，所以這種失敗需要人工補救。
      logger.error(
        "[ecpay] 付款失敗通知處理失敗，需人工檢查！" +
          `session=${sessionId}｜綠界訂單=${parsed.ecpayTradeNo ?? "-"}｜` +
          `MerchantTradeNo=${parsed.merchantTradeNo}｜錯誤=${describeError(error)}`
      )
    }

    return
  }

  try {
    // 付款成功的所有收尾（建立／補記訂單、請款、物流單、ERP、確認信）都在
    // settleEcpayPayment 裡，回呼與補查任務共用同一支，避免重複處理。
    const settled = await settleEcpayPayment(req.scope, {
      sessionId,
      merchantTradeNo: parsed.merchantTradeNo,
      ecpayTradeNo: parsed.ecpayTradeNo,
      amount: parsed.amount,
      rtnCode: parsed.rtnCode,
      rtnMsg: parsed.rtnMsg,
      paidAt: payload.PaymentDate,
      paymentType: payload.PaymentType,
    })

    logger.info(
      `[ecpay] 回呼處理完成：付款成功` +
        `${settled.alreadySettled ? "（訂單與請款都已完成，未重複處理）" : ""}｜` +
        `session=${sessionId}｜綠界訂單=${parsed.ecpayTradeNo ?? "-"}｜NT$${parsed.amount}`
    )
  } catch (error) {
    // 已經回過 1|OK 了，這裡只能記錄。綠界不會再重試，所以這種失敗需要人工補救 --
    // 因此刻意記成 error 等級並附上足以人工對帳的所有識別碼。
    logger.error(
      "[ecpay] 付款已成功但 Medusa 端處理失敗，需人工檢查！" +
        `session=${sessionId}｜綠界訂單=${parsed.ecpayTradeNo}｜` +
        `MerchantTradeNo=${parsed.merchantTradeNo}｜NT$${parsed.amount}｜` +
        `錯誤=${describeError(error)}`
    )
  }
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
