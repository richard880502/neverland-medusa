import type { IPaymentModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type RecordEcpayPaymentResultInput = {
  sessionId: string
  amount: number
  paid: boolean
  ecpayTradeNo?: string
  merchantTradeNo: string
  rtnCode: string
  rtnMsg: string
  paidAt?: string
  paymentType?: string
}

/**
 * 把綠界回呼的付款結果寫進 payment session。
 *
 * 為什麼一定要先做這一步，才能觸發 processPaymentWorkflow：
 * processPaymentWorkflow 會回頭呼叫 provider 的 authorizePayment()，而我們的
 * provider 刻意不「樂觀授權」（不會因為被呼叫就宣稱已付款），它只依據 session
 * data 裡的 paid 旗標回報狀態。若順序顛倒，authorizePayment 會回 pending，
 * Medusa 就會拋 "Session ... was not authorized with the provider" 而不建立訂單。
 *
 * 這裡寫入的資料同時也是人工對帳用的稽核軌跡（綠界訂單編號、金額、時間）。
 */
const recordPaymentResultStep = createStep(
  "record-payment-result",
  async (input: RecordEcpayPaymentResultInput, { container }) => {
    const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

    const existing = await paymentModule
      .retrievePaymentSession(input.sessionId)
      .catch(() => null)

    await paymentModule.updatePaymentSession({
      id: input.sessionId,
      amount: input.amount,
      currency_code: "twd",
      data: {
        ...(existing?.data ?? {}),
        paid: input.paid,
        failed: !input.paid,
        ecpay_trade_no: input.ecpayTradeNo,
        ecpay_merchant_trade_no: input.merchantTradeNo,
        ecpay_rtn_code: input.rtnCode,
        ecpay_rtn_msg: input.rtnMsg,
        ecpay_paid_at: input.paidAt,
        ecpay_payment_type: input.paymentType,
      },
    })

    // 沒有 compensate：付款結果是綠界告知的既成事實，回滾成「未付款」
    // 只會讓資料與實際金流不符，反而更難對帳。失敗要靠日誌人工處理。
    return new StepResponse({ sessionId: input.sessionId })
  }
)

export const recordEcpayPaymentResultWorkflow = createWorkflow(
  "record-ecpay-payment-result",
  (input: RecordEcpayPaymentResultInput) => {
    const result = recordPaymentResultStep(input)
    return new WorkflowResponse(result)
  }
)
