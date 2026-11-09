import type { IPaymentModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import type { EcpayPaymentInfo } from "../../modules/ecpay-payment/lib/ecpay-aio"
import {
  buildPaymentInfoSessionData,
  decidePaymentInfoWrite,
} from "../../modules/ecpay-payment/lib/payment-session-data"

export type RecordEcpayPaymentInfoInput = {
  sessionId: string
  merchantTradeNo: string
  ecpayTradeNo?: string
  rtnCode: string
  rtnMsg: string
  amount: number
  paymentInfo: EcpayPaymentInfo
}

export type RecordEcpayPaymentInfoResult = {
  sessionId: string
  /** true 代表這次通知被忽略（session 已付款或不存在） */
  skipped: boolean
  reason?: string
}

/**
 * 把綠界的**取號**結果寫進 payment session。
 *
 * 取號 ≠ 付款。這一步刻意**不**設定 `paid` / `failed`，session 維持 pending，
 * 訂單也不會成立 —— 客人此時只是拿到虛擬帳號或繳費條碼，錢還沒進來。
 * 真正成立訂單的是之後那次 RtnCode=1 的付款完成回呼。
 *
 * ## 冪等
 *
 * 綠界的通知會重送（每 5-15 分鐘、每日最多 4 次），所以這一步必須可以重複執行：
 *   - 寫入方式是覆寫既有 data 的同名欄位，重送同一筆結果不會產生任何差異
 *   - 若 session 已經是付款完成狀態（paid=true），直接略過不寫。
 *     這是防「通知亂序」：取號通知延遲重送、卻在付款完成通知之後才抵達時，
 *     若照寫會把已付款的 session data 蓋回未付款的樣子。
 */
const recordPaymentInfoStep = createStep(
  "record-payment-info",
  async (input: RecordEcpayPaymentInfoInput, { container }) => {
    const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

    const existing = await paymentModule
      .retrievePaymentSession(input.sessionId)
      .catch(() => null)

    if (!existing) {
      return new StepResponse<RecordEcpayPaymentInfoResult>({
        sessionId: input.sessionId,
        skipped: true,
        reason: "找不到對應的 payment session",
      })
    }

    const existingData = (existing.data ?? {}) as Record<string, unknown>
    const decision = decidePaymentInfoWrite(existingData)

    if (!decision.apply) {
      return new StepResponse<RecordEcpayPaymentInfoResult>({
        sessionId: input.sessionId,
        skipped: true,
        reason: decision.reason,
      })
    }

    await paymentModule.updatePaymentSession({
      id: input.sessionId,
      amount: input.amount,
      currency_code: "twd",
      // 前台付款完成頁靠 data.ecpay_payment_info 顯示虛擬帳號／條碼給客人
      data: buildPaymentInfoSessionData(existingData, {
        merchantTradeNo: input.merchantTradeNo,
        ecpayTradeNo: input.ecpayTradeNo,
        rtnCode: input.rtnCode,
        rtnMsg: input.rtnMsg,
        paymentInfo: input.paymentInfo,
        recordedAt: new Date().toISOString(),
      }),
    })

    // 沒有 compensate：取號是綠界告知的既成事實（虛擬帳號已經發給客人了），
    // 回滾成「沒取號」只會讓客人看不到繳費資訊，反而更糟。
    return new StepResponse<RecordEcpayPaymentInfoResult>({
      sessionId: input.sessionId,
      skipped: false,
    })
  }
)

export const recordEcpayPaymentInfoWorkflow = createWorkflow(
  "record-ecpay-payment-info",
  (input: RecordEcpayPaymentInfoInput) => {
    const result = recordPaymentInfoStep(input)
    return new WorkflowResponse(result)
  }
)
