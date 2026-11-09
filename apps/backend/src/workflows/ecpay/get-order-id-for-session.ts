import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type GetOrderIdForSessionInput = {
  sessionId: string
}

export type GetOrderIdForSessionResult = {
  orderId: string | null
}

/**
 * 查一個 payment session 目前有沒有連到一筆已建立的訂單。
 *
 * 非同步付款（ATM／CVS／BARCODE）會有兩次回呼：第一次「取號成功」時就會
 * 提早建立訂單（`pending_authorization`，見 service.ts 的 authorizePayment()）；
 * 第二次「真正付款完成」的回呼落地時，訂單可能已經存在，這時候要呼叫
 * `authorizePaymentSessionForOrderWorkflow`（會補上 order transaction，後台
 * 付款金額/狀態才會正確），而不是 `processPaymentWorkflow` 那個會嘗試重新
 * 建立訂單的路徑。這支workflow 就是用來分辨這兩種情境。
 *
 * 查詢方式跟 Medusa 核心 `authorize-payment-session-for-order` workflow
 * 用的是同一套 `payment_session -> order_payment_collection` 路徑
 * （@medusajs/core-flows/dist/payment/workflows/authorize-payment-session-for-order.js），
 * 不是憑空設計的。
 */
const getOrderIdForSessionStep = createStep(
  "get-order-id-for-session",
  async (input: GetOrderIdForSessionInput, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const { data: paymentSessions } = await query.graph({
      entity: "payment_session",
      fields: ["id", "payment_collection_id"],
      filters: { id: input.sessionId },
    })

    const paymentCollectionId = paymentSessions[0]?.payment_collection_id

    if (!paymentCollectionId) {
      return new StepResponse<GetOrderIdForSessionResult>({ orderId: null })
    }

    const { data: orderPaymentCollections } = await query.graph({
      entity: "order_payment_collection",
      fields: ["order.id"],
      filters: { payment_collection_id: paymentCollectionId },
    })

    const orderId = orderPaymentCollections[0]?.order?.id ?? null

    return new StepResponse<GetOrderIdForSessionResult>({ orderId })
  }
)

export const getOrderIdForSessionWorkflow = createWorkflow(
  "get-order-id-for-session",
  (input: GetOrderIdForSessionInput) => {
    const result = getOrderIdForSessionStep(input)
    return new WorkflowResponse(result)
  }
)
