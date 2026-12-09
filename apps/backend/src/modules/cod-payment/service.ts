/**
 * 貨到付款（取貨付款）的 Medusa payment provider，完整 id `pp_cod_cod`。
 *
 * 流程：
 *   1. 結帳選 pp_cod_cod -> initiatePayment（不呼叫任何外部服務）
 *   2. 完成購物車 -> authorizePayment 立即回 authorized，訂單成立
 *      （「只限綠界超商取貨」的檢查在 complete-cart validate hook，
 *       因為 provider 看不到購物車，見 lib/cod-rules.ts）
 *   3. order.placed -> subscribers/order-placed-cod-logistics.ts 建立
 *      IsCollection=Y 的綠界超商物流單，由綠界在取貨時向客人代收
 *   4. 綠界撥款後，店務在 Medusa 後台對該付款按「Capture」記為已收款；
 *      capturePayment 不做任何外部呼叫。
 */

import { randomUUID } from "crypto"
import { AbstractPaymentProvider } from "@medusajs/framework/utils"
import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"

class CodPaymentProviderService extends AbstractPaymentProvider<
  Record<string, unknown>
> {
  static identifier = "cod"

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    return {
      id: `cod_${randomUUID()}`,
      status: "pending",
      data: { ...(input.data ?? {}), payment_method: "cod" },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    return {
      status: "authorized",
      data: { ...(input.data ?? {}), payment_method: "cod" },
    }
  }

  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return {
      data: { ...(input.data ?? {}), captured_at: new Date().toISOString() },
    }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const data = (input.data ?? {}) as Record<string, unknown>
    return {
      status: data.captured_at ? "captured" : "authorized",
      data,
    }
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    return { data: { ...(input.data ?? {}), payment_method: "cod" } }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: input.data ?? {} }
  }

  /** 錢是綠界代收後撥款，退款由人工處理；這裡只記錄 Medusa 端的狀態。 */
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    return { data: input.data ?? {} }
  }

  async getWebhookActionAndData(
    _payload: ProviderWebhookPayload["payload"]
  ): Promise<WebhookActionResult> {
    return { action: "not_supported" }
  }
}

export default CodPaymentProviderService
