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
 *      若訂單在第 1 步已經提早建立過，這裡改呼叫
 *      authorizePaymentSessionForOrderWorkflow 補上付款紀錄，並在這裡手動
 *      觸發「付款完成」信（因為 order.placed 事件不會在這裡重複觸發）。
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
 * 建單失敗（例如門市代碼超過 6 碼，見 ecpay-logistics/lib/sanitize.ts 的
 * RECEIVER_STORE_ID_MAX_LENGTH 說明）不影響付款本身，只記錄 error 讓人工
 * 事後處理——物流單一旦在綠界那邊建立就沒有補償機制（見
 * workflows/ecpay-logistics/create-logistics-order.ts 的說明），跟請款
 * 失敗是同一種容錯態度。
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
import { ContainerRegistrationKeys, PaymentActions } from "@medusajs/framework/utils"
import {
  authorizePaymentSessionForOrderWorkflow,
  capturePaymentWorkflow,
  processPaymentWorkflow,
} from "@medusajs/medusa/core-flows"

import { resolveLogisticsOrderInput } from "../../../modules/ecpay-logistics/lib/resolve-order-input"
import {
  ECPAY_CALLBACK_ACK,
  parseCallback,
} from "../../../modules/ecpay-payment/lib/ecpay-aio"
import { NEVERLAND_SETTINGS } from "../../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../../modules/neverland-settings/service"
import { createEcpayLogisticsOrderWorkflow } from "../../../workflows/ecpay-logistics/create-logistics-order"
import { getEcpayLogisticsContextForOrderWorkflow } from "../../../workflows/ecpay-logistics/get-logistics-context-for-order"
import { getOrderIdForSessionWorkflow } from "../../../workflows/ecpay/get-order-id-for-session"
import { getPaymentIdForSessionWorkflow } from "../../../workflows/ecpay/get-payment-id-for-session"
import { recordEcpayPaymentInfoWorkflow } from "../../../workflows/ecpay/record-payment-info"
import { recordEcpayPaymentResultWorkflow } from "../../../workflows/ecpay/record-payment-result"
import { syncOrderToErpWorkflow } from "../../../workflows/neverland-erp-sync/sync-order-to-erp"
import { sendOrderConfirmationWorkflow } from "../../../workflows/send-order-confirmation"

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

    // 非同步付款方式（ATM／CVS／BARCODE）的訂單在「取號成功」時就已經提早
    // 建立（見上面的 payment_info 分支），所以這裡的真付款完成回呼落地時，
    // 訂單可能已經存在——這種情況要呼叫 authorizePaymentSessionForOrderWorkflow
    // （會補上 order transaction，後台付款金額/狀態才會正確算對），不能沿用
    // processPaymentWorkflow 那個原本設計給「訂單還不存在」情境的路徑。
    //
    // 訂單還不存在（信用卡、或任何方式第一次就直接授權）維持原本呼叫
    // processPaymentWorkflow 的邏輯：
    //   AUTHORIZED -> 標記 session 已授權，並自動把對應購物車轉成訂單
    //                 （@medusajs/core-flows 的 completeCartAfterPaymentStep）
    //   FAILED     -> 標記付款失敗
    //
    // 綠界重送同一筆回呼時，兩條路徑都是安全的：訂單已存在就不會再建一次。
    let existingOrderId: string | null = null

    if (parsed.paid) {
      const { result } = await getOrderIdForSessionWorkflow(req.scope).run({
        input: { sessionId },
      })
      existingOrderId = result.orderId
    }

    if (existingOrderId) {
      const { result: payment } = await authorizePaymentSessionForOrderWorkflow(
        req.scope
      ).run({
        input: { payment_session_id: sessionId },
      })

      if (payment?.id) {
        await captureEcpayPayment(req.scope, payment.id, sessionId, logger)
      }

      await maybeCreateEcpayLogisticsOrder(req.scope, existingOrderId, logger)
      await maybeSyncOrderToErp(req.scope, existingOrderId, logger)

      // order.placed 已經在「取號成功」提早建立訂單那次觸發過（那時寄的是
      // 「請完成付款」信），不會在這裡再觸發第二次，所以「付款完成，感謝
      // 購物」的信要在這裡手動寄——直接重用 sendOrderConfirmationWorkflow，
      // 客人收到的內容跟信用卡即時付款那條路徑完全一樣。
      try {
        await sendOrderConfirmationWorkflow(req.scope).run({
          input: { id: existingOrderId },
        })
      } catch (error) {
        // 付款本身已經處理成功，寄信失敗不該讓整個回呼回報失敗——記錄下來
        // 讓人工可以補寄，不影響訂單本身的正確性。
        logger.error(
          "[ecpay] 非同步付款完成，但補寄「付款完成」信失敗，需人工檢查！" +
            `order=${existingOrderId}｜session=${sessionId}｜` +
            `錯誤=${describeError(error)}`
        )
      }
    } else {
      await processPaymentWorkflow(req.scope).run({
        input: {
          action: parsed.paid ? PaymentActions.AUTHORIZED : PaymentActions.FAILED,
          data: { session_id: sessionId, amount: parsed.amount },
        },
      })

      if (parsed.paid) {
        const { result: paymentLookup } = await getPaymentIdForSessionWorkflow(
          req.scope
        ).run({ input: { sessionId } })

        if (paymentLookup.paymentId) {
          await captureEcpayPayment(
            req.scope,
            paymentLookup.paymentId,
            sessionId,
            logger
          )
        }

        const { result: newOrderLookup } = await getOrderIdForSessionWorkflow(
          req.scope
        ).run({ input: { sessionId } })

        if (newOrderLookup.orderId) {
          await maybeCreateEcpayLogisticsOrder(
            req.scope,
            newOrderLookup.orderId,
            logger
          )
          await maybeSyncOrderToErp(req.scope, newOrderLookup.orderId, logger)
        } else {
          logger.error(
            "[ecpay-logistics] 付款成功但查不到訂單，無法嘗試建立物流單！" +
              `session=${sessionId}`
          )
        }
      }
    }

    logger.info(
      `[ecpay] 回呼處理完成：${parsed.paid ? "付款成功" : "付款失敗"}` +
        `${existingOrderId ? "（非同步方式，訂單早已建立）" : ""}｜` +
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
 * 授權成功後補請款，讓 Medusa 後台的「已付款總額」統計數字對得上——見檔頭
 * 「為什麼授權成功後還要手動呼叫 capturePaymentWorkflow」的說明。
 *
 * 失敗只記錄 error，不往外拋：呼叫端已經完成付款授權/建立訂單，請款只是
 * 補後台統計數字，不該讓這個失敗影響回呼本身的成功回報。
 */
async function captureEcpayPayment(
  scope: MedusaRequest["scope"],
  paymentId: string,
  sessionId: string,
  logger: { error: (message: string) => void }
): Promise<void> {
  try {
    await capturePaymentWorkflow(scope).run({
      input: { payment_id: paymentId },
    })
  } catch (error) {
    logger.error(
      "[ecpay] 付款授權成功，但補請款(capture)失敗，後台「已付款總額」數字會不準，需人工處理！" +
        `payment=${paymentId}｜session=${sessionId}｜錯誤=${describeError(error)}`
    )
  }
}

/**
 * 付款完成後，如果這筆訂單有超商取貨的選店資料，嘗試自動建立真實物流單。
 * 見檔頭「為什麼付款完成後還要嘗試建立真實物流單」的說明。
 *
 * 這裡每一步失敗都只記錄、不往外拋——建物流單失敗不該讓已經確認成功的
 * 付款回呼跟著回報失敗，物流單本來就需要能夠事後人工補建。
 */
async function maybeCreateEcpayLogisticsOrder(
  scope: MedusaRequest["scope"],
  orderId: string,
  logger: { info: (message: string) => void; error: (message: string) => void }
): Promise<void> {
  const { result: context } = await getEcpayLogisticsContextForOrderWorkflow(
    scope
  ).run({ input: { orderId } })

  if (context.alreadyCreatedId) {
    logger.info(
      "[ecpay-logistics] 這筆訂單已經建過物流單（綠界重送回呼屬正常現象），略過：" +
        `order=${orderId}｜logistics_order=${context.alreadyCreatedId}`
    )
    return
  }

  const resolved = resolveLogisticsOrderInput(context)

  if (resolved.status === "not_applicable") {
    // 不是超商取貨訂單（例如郵局宅配），靜默略過，不算錯誤、不用記 log。
    return
  }

  if (resolved.status === "invalid") {
    logger.error(
      `[ecpay-logistics] 訂單無法自動建立物流單，需人工處理！order=${orderId}｜` +
        `原因=${resolved.reason}`
    )
    return
  }

  try {
    const { result } = await createEcpayLogisticsOrderWorkflow(scope).run({
      input: {
        orderId,
        // 不傳 isCollection：預設 false -> IsCollection "N"，不代收——
        // Neverland 只有線上先付款，沒有貨到付款這種商業模式。
        ...resolved.input,
      },
    })

    logger.info(
      "[ecpay-logistics] 自動建立物流單成功：" +
        `order=${orderId}｜物流子類型=${resolved.input.logisticsSubType}｜` +
        `門市=${resolved.input.receiverStoreName ?? "-"}｜` +
        `綠界物流交易編號=${result.allPayLogisticsId}`
    )
  } catch (error) {
    logger.error(
      "[ecpay-logistics] 自動建立物流單失敗，綠界端可能已產生孤兒物流單，需人工核對！" +
        `order=${orderId}｜物流子類型=${resolved.input.logisticsSubType}｜` +
        `門市=${resolved.input.receiverStoreName ?? "-"}｜錯誤=${describeError(error)}`
    )
  }
}

/**
 * 付款完成後，把訂單的庫存異動同步到 ERP（stockflow-erp）。跟
 * maybeCreateEcpayLogisticsOrder 同一個呼叫時機——這是「錢真的到帳」
 * 那一刻，不是 order.placed（那個事件在 ATM／CVS 只是取號成功、還沒真的
 * 收到錢時就會先觸發一次，見 subscribers/order-placed.ts 的說明）。
 *
 * 冪等性與失敗記錄都在 syncOrderToErpWorkflow 內部處理（見
 * workflows/neverland-erp-sync/sync-order-to-erp.ts），這裡只負責呼叫、
 * 記 log、絕不往外拋——ERP 同步失敗不該讓已經確認成功的付款回呼跟著
 * 回報失敗，失敗的訂單會被 jobs/retry-failed-erp-sync.ts 排程掃到重試。
 */
async function maybeSyncOrderToErp(
  scope: MedusaRequest["scope"],
  orderId: string,
  logger: { warn: (message: string) => void }
): Promise<void> {
  try {
    const { result } = await syncOrderToErpWorkflow(scope).run({
      input: { order_id: orderId },
    })

    if (result.status === "failed") {
      logger.warn(
        `[erp-sync] 訂單同步到 ERP 失敗，等排程重試：order=${orderId}｜` +
          `原因=${result.reason ?? "-"}`
      )
    }
  } catch (error) {
    logger.warn(
      `[erp-sync] 呼叫訂單同步 workflow 時發生未預期錯誤：order=${orderId}｜` +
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
