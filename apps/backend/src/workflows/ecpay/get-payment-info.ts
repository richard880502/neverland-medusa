import type { IPaymentModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type GetEcpayPaymentInfoInput = {
  sessionId: string
}

export type EcpayPaymentInfoView = {
  session_id: string
  status: string
  /** Credit / ATM / BARCODE。舊的 session 可能沒有這個欄位，那就是信用卡。 */
  payment_method: string
  /** 非同步付款（ATM／條碼）才會有繳費資訊 */
  is_async: boolean
  paid: boolean
  merchant_trade_no?: string
  ecpay_trade_no?: string
  /** 尚未取號時是 null */
  payment_info: Record<string, unknown> | null
  /** 取號時間（ISO8601），尚未取號時是 null */
  payment_info_at: string | null
}

/**
 * 讀出 payment session 裡的綠界繳費資訊，給前台的付款完成頁顯示。
 *
 * **只回傳白名單欄位**。session data 裡還有整組送往綠界的參數（含 CheckMacValue、
 * MerchantID），那些沒有理由給前台，多回傳只是擴大暴露面。
 *
 * 授權模型：payment session id 本身就是憑證 —— 它只在結帳當下交給該位消費者的
 * 瀏覽器，不會出現在任何列表 API。這與 Medusa 對 cart id 的處理一致。
 */
const getPaymentInfoStep = createStep(
  "get-payment-info",
  async (input: GetEcpayPaymentInfoInput, { container }) => {
    const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

    const session = await paymentModule
      .retrievePaymentSession(input.sessionId)
      .catch(() => null)

    if (!session) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `找不到 payment session：${input.sessionId}`
      )
    }

    const data = (session.data ?? {}) as Record<string, unknown>
    const paymentInfo = data.ecpay_payment_info

    const view: EcpayPaymentInfoView = {
      session_id: session.id,
      status: String(session.status),
      payment_method:
        typeof data.payment_method === "string" ? data.payment_method : "Credit",
      is_async: data.is_async === true,
      paid: data.paid === true,
      merchant_trade_no:
        typeof data.ecpay_merchant_trade_no === "string"
          ? data.ecpay_merchant_trade_no
          : undefined,
      ecpay_trade_no:
        typeof data.ecpay_trade_no === "string" ? data.ecpay_trade_no : undefined,
      payment_info:
        paymentInfo && typeof paymentInfo === "object"
          ? (paymentInfo as Record<string, unknown>)
          : null,
      payment_info_at:
        typeof data.ecpay_payment_info_at === "string"
          ? data.ecpay_payment_info_at
          : null,
    }

    return new StepResponse(view)
  }
)

export const getEcpayPaymentInfoWorkflow = createWorkflow(
  "get-ecpay-payment-info",
  (input: GetEcpayPaymentInfoInput) => {
    const result = getPaymentInfoStep(input)
    return new WorkflowResponse(result)
  }
)
