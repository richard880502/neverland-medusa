import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type GetPaymentIdForSessionInput = {
  sessionId: string
}

export type GetPaymentIdForSessionResult = {
  paymentId: string | null
}

/**
 * 查一個 payment session 目前有沒有對應的 Payment 記錄（授權成功後才會有）。
 *
 * 用途：綠界的付款方式（信用卡／ATM／CVS／BARCODE）都是 ReturnURL 一收到
 * RtnCode=1 就代表錢已經確定收到、沒有另外的「請款」動作（見
 * ecpay-payment/service.ts 的 capturePayment() 說明）。但 Medusa 把
 * 「授權（authorized）」跟「請款（captured）」當成兩個獨立狀態，授權完
 * 不會自動請款，後台會一直卡在「已授權、待請款」、「已付款總額」永遠是
 * $0——這支 workflow 就是用來在授權成功後找出剛建立的 Payment id，交給
 * `capturePaymentWorkflow` 補上請款這一步。
 *
 * 用 payment_session_id 直接查（跟 @medusajs/core-flows 的
 * process-payment.js 用的是同一個查詢寫法），不必先繞去查訂單——授權
 * 成功後 Payment 記錄一定已經存在，不需要 order_payment_collection 那段
 * 中介查詢。
 */
const getPaymentIdForSessionStep = createStep(
  "get-payment-id-for-session",
  async (input: GetPaymentIdForSessionInput, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const { data: payments } = await query.graph({
      entity: "payment",
      fields: ["id"],
      filters: { payment_session_id: input.sessionId },
    })

    return new StepResponse<GetPaymentIdForSessionResult>({
      paymentId: payments[0]?.id ?? null,
    })
  }
)

export const getPaymentIdForSessionWorkflow = createWorkflow(
  "get-payment-id-for-session",
  (input: GetPaymentIdForSessionInput) => {
    const result = getPaymentIdForSessionStep(input)
    return new WorkflowResponse(result)
  }
)
