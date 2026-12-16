import type {
  ILockingModule,
  Logger,
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  PaymentActions,
} from "@medusajs/framework/utils"
import {
  authorizePaymentSessionForOrderWorkflow,
  capturePaymentWorkflow,
  processPaymentWorkflow,
} from "@medusajs/medusa/core-flows"

import { createLogisticsForOrderWorkflow } from "../ecpay-logistics/create-logistics-for-order"
import { getOrderIdForSessionWorkflow } from "./get-order-id-for-session"
import { getPaymentIdForSessionWorkflow } from "./get-payment-id-for-session"
import { recordEcpayPaymentResultWorkflow } from "./record-payment-result"
import { syncOrderToErpWorkflow } from "../neverland-erp-sync/sync-order-to-erp"
import { sendOrderConfirmationWorkflow } from "../send-order-confirmation"
import { describeError } from "../lib/describe-error"

export type SettleEcpayPaymentInput = {
  sessionId: string
  merchantTradeNo: string
  ecpayTradeNo?: string
  amount: number
  rtnCode: string
  rtnMsg: string
  paidAt?: string
  paymentType?: string
}

export type SettleEcpayPaymentResult = {
  orderId: string
  alreadySettled: boolean
}

/**
 * 把一筆「綠界說這筆已經付款」的通知收斂成訂單＋付款記錄。
 *
 * 同一筆通知會從兩個地方同時送進來：API 進程的 ReturnURL 回呼，以及 worker
 * 進程的補查任務（回呼遺失時的救援）。沒有鎖就會兩邊都查到「訂單不存在」
 * 而各自建立一次訂單，所以整個流程跑在同一把 lock 裡。
 */
export async function settleEcpayPayment(
  container: MedusaContainer,
  input: SettleEcpayPaymentInput
): Promise<SettleEcpayPaymentResult> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query =
    container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const locking = container.resolve<ILockingModuleService>(Modules.LOCKING)

  return await locking.execute(
    `ecpay-settle:${input.sessionId}`,
    async () => {
      const { result: orderLookup } =
        await getOrderIdForSessionWorkflow(container).run({
          input: { sessionId: input.sessionId },
        })

      const { data: payments } = await query.graph({
        entity: "payment",
        fields: ["id", "captured_at"],
        filters: { payment_session_id: input.sessionId },
      })

      const payment = (payments[0] ?? null) as
        | { id: string; captured_at: string | null }
        | null

      // 訂單與請款都已經完成：這是重複通知（綠界重送，或回呼與補查任務
      // 同時抵達），什麼都不改，直接回報成功。
      if (orderLookup.orderId && payment?.captured_at) {
        return { orderId: orderLookup.orderId, alreadySettled: true }
      }

      // 順序很重要：必須先把付款結果寫回 payment session，才能觸發下一個
      // workflow。原因見 record-payment-result.ts 的說明。
      await recordEcpayPaymentResultWorkflow(container).run({
        input: {
          sessionId: input.sessionId,
          amount: input.amount,
          paid: true,
          ecpayTradeNo: input.ecpayTradeNo,
          merchantTradeNo: input.merchantTradeNo,
          rtnCode: input.rtnCode,
          rtnMsg: input.rtnMsg,
          paidAt: input.paidAt,
          paymentType: input.paymentType,
        },
      })

      // 訂單已存在：非同步付款（ATM／CVS／BARCODE）在「取號成功」時就提早
      // 建立過訂單，這裡要補上付款紀錄，不能沿用 processPaymentWorkflow
      // 那個原本設計給「訂單還不存在」情境的路徑。
      if (orderLookup.orderId) {
        const orderId = orderLookup.orderId

        // 查到 Payment 記錄就代表已授權、只是還沒請款；這種 session 再呼叫
        // authorizePaymentSessionForOrderWorkflow 會直接拋錯，所以直接用查
        // 到的 id 補請款。
        let paymentId = payment?.id ?? null

        if (!paymentId) {
          const { result: authorized } =
            await authorizePaymentSessionForOrderWorkflow(container).run({
              input: { payment_session_id: input.sessionId },
            })

          paymentId = authorized?.id ?? null
        }

        if (paymentId) {
          await captureEcpayPayment(
            container,
            paymentId,
            input.sessionId,
            logger
          )
        }

        await maybeCreateEcpayLogisticsOrder(container, orderId, logger)
        await maybeSyncOrderToErp(container, orderId, logger)

        // order.placed 已經在「取號成功」提早建立訂單那次觸發過（那時寄的是
        // 「請完成付款」信），不會在這裡再觸發第二次，所以「付款完成，感謝
        // 購物」的信要在這裡手動寄——直接重用 sendOrderConfirmationWorkflow，
        // 客人收到的內容跟信用卡即時付款那條路徑完全一樣。
        await maybeSendOrderConfirmation(
          container,
          orderId,
          input.sessionId,
          logger
        )

        return { orderId, alreadySettled: false }
      }

      // 訂單還不存在（信用卡、或任何方式第一次就直接授權）：
      // AUTHORIZED -> 標記 session 已授權，並自動把對應購物車轉成訂單
      //                （@medusajs/core-flows 的 completeCartAfterPaymentStep）
      await processPaymentWorkflow(container).run({
        input: {
          action: PaymentActions.AUTHORIZED,
          data: { session_id: input.sessionId, amount: input.amount },
        },
      })

      const { result: newOrderLookup } =
        await getOrderIdForSessionWorkflow(container).run({
          input: { sessionId: input.sessionId },
        })

      // 錢已經收了、訂單卻沒成立，這種情況一定要有人接手，所以往外拋。
      if (!newOrderLookup.orderId) {
        throw new Error("付款成功但訂單沒有成立")
      }

      const { result: paymentLookup } =
        await getPaymentIdForSessionWorkflow(container).run({
          input: { sessionId: input.sessionId },
        })

      if (paymentLookup.paymentId) {
        await captureEcpayPayment(
          container,
          paymentLookup.paymentId,
          input.sessionId,
          logger
        )
      }

      await maybeCreateEcpayLogisticsOrder(
        container,
        newOrderLookup.orderId,
        logger
      )
      await maybeSyncOrderToErp(container, newOrderLookup.orderId, logger)

      return { orderId: newOrderLookup.orderId, alreadySettled: false }
    },
    { timeout: 60 }
  )
}

/**
 * 授權成功後補請款，讓 Medusa 後台的「已付款總額」統計數字對得上——綠界
 * 不管哪種付款方式，收到 RtnCode=1 就代表錢已經確定收到，沒有另外的
 * 「請款」動作可以呼叫（見 ecpay-payment/service.ts 的 capturePayment()），
 * 但 Medusa 把「授權（authorized）」跟「請款（captured）」當成兩個獨立狀態，
 * 授權完不會自動請款。
 *
 * 失敗只記錄 error，不往外拋：呼叫端已經完成付款授權/建立訂單，請款只是
 * 補後台統計數字，不該讓這個失敗影響已經成立的訂單。
 */
async function captureEcpayPayment(
  container: MedusaContainer,
  paymentId: string,
  sessionId: string,
  logger: Logger
): Promise<void> {
  try {
    await capturePaymentWorkflow(container).run({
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
 * 付款完成後，如果這筆訂單是超商取貨，自動建立真實物流單：選店資訊在選店
 * 當下就寫進 cart.metadata，但綠界的物流建單 API 要收運費，太早建會產生
 * 一張沒人付錢的物流單，所以要在「錢真的到帳」的這一刻才建。
 *
 * 沒建成會留下紀錄並自動重試（見 create-logistics-for-order.ts），這裡不往外拋：
 * 物流單的問題不該讓已經確認成功的付款回報失敗。
 */
async function maybeCreateEcpayLogisticsOrder(
  container: MedusaContainer,
  orderId: string,
  logger: Logger
): Promise<void> {
  try {
    await createLogisticsForOrderWorkflow(container).run({
      input: { orderId, trigger: "auto" },
    })
  } catch (error) {
    logger.error(
      "[ecpay-logistics] 自動建立物流單時發生未預期錯誤，請到訂單頁手動建立！" +
        `order=${orderId}｜錯誤=${describeError(error)}`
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
 * 記 log、絕不往外拋——ERP 同步失敗不該讓已經確認成功的付款回報失敗，
 * 失敗的訂單會被 jobs/retry-failed-erp-sync.ts 排程掃到重試。
 */
async function maybeSyncOrderToErp(
  container: MedusaContainer,
  orderId: string,
  logger: Logger
): Promise<void> {
  try {
    const { result } = await syncOrderToErpWorkflow(container).run({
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
 * 訂單早就存在（非同步付款在取號成功時就建立過）時，補寄「付款完成，感謝
 * 購物」信：order.placed 不會在這裡再觸發第二次。
 *
 * 寄信失敗不往外拋：付款本身已經處理成功，記錄下來讓人工可以補寄即可。
 */
async function maybeSendOrderConfirmation(
  container: MedusaContainer,
  orderId: string,
  sessionId: string,
  logger: Logger
): Promise<void> {
  try {
    await sendOrderConfirmationWorkflow(container).run({
      input: { id: orderId },
    })
  } catch (error) {
    logger.error(
      "[ecpay] 付款完成，但補寄「付款完成」信失敗，需人工檢查！" +
        `order=${orderId}｜session=${sessionId}｜錯誤=${describeError(error)}`
    )
  }
}
