/**
 * 銀行轉帳的 Medusa payment provider，完整 id `pp_bank-transfer_bank-transfer`。
 *
 * 流程（跟貨到付款 pp_cod_cod 一樣，只是收款管道不同）：
 *   1. 結帳選銀行轉帳 -> initiatePayment（不呼叫任何外部服務）
 *   2. 完成購物車 -> authorizePayment 立即回 authorized，訂單成立，不跳轉
 *   3. 客人自行匯款；店務確認款項到帳後，在 Medusa 後台對該付款按「Capture」
 *      記為已收款。capturePayment 不做任何外部呼叫。
 *
 * 帳號資料不放在這裡（也不放 git），由 neverland-settings 的 `bank_transfer`
 * 群組提供，見 lib/get-bank-transfer-info.ts。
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
  RetrievePaymentInput,
  RetrievePaymentOutput,
} from "@medusajs/framework/types"

type BankTransferOptions = Record<string, unknown>

/** 型別取法同 cod-payment/service.ts（避開兩份 @medusajs/types 的 BigNumberInput 不相容） */
type Base = AbstractPaymentProvider<BankTransferOptions>
type In<K extends keyof Base> = Base[K] extends (input: infer I) => unknown ? I : never
type Out<K extends keyof Base> = Base[K] extends (...args: never[]) => infer R ? R : never

class BankTransferPaymentProviderService extends AbstractPaymentProvider<BankTransferOptions> {
  static identifier = "bank-transfer"

  constructor(container: Record<string, unknown>, options: BankTransferOptions = {}) {
    super(container, options)
  }

  async initiatePayment(input: In<"initiatePayment">): Out<"initiatePayment"> {
    return {
      id: `bank_transfer_${randomUUID()}`,
      status: "pending",
      data: { ...(input.data ?? {}), payment_method: "bank_transfer" },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    return {
      status: "authorized",
      data: { ...(input.data ?? {}), payment_method: "bank_transfer" },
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

  async updatePayment(input: In<"updatePayment">): Out<"updatePayment"> {
    return { data: { ...(input.data ?? {}), payment_method: "bank_transfer" } }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: input.data ?? {} }
  }

  /** 退款由店務人工匯回，這裡只記錄 Medusa 端的狀態。 */
  async refundPayment(input: In<"refundPayment">): Out<"refundPayment"> {
    return { data: input.data ?? {} }
  }

  async getWebhookActionAndData(
    _payload: In<"getWebhookActionAndData">
  ): Out<"getWebhookActionAndData"> {
    return { action: "not_supported" }
  }
}

export default BankTransferPaymentProviderService
