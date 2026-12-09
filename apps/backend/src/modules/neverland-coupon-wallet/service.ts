import { MedusaService } from "@medusajs/framework/utils"

import CouponWalletEntry from "./models/coupon-wallet-entry"

export interface CreateWalletEntryInput {
  customerId: string
  promotionId: string
  code: string
  description: string | null
  source: string
  issuedBy?: string | null
  claimedAt?: Date
}

/**
 * 這一層只做資料存取，判斷（有效性、分類、發券的業務規則）都放在
 * lib/ 純函式跟 workflows 裡——照這個專案既有的模組慣例
 * （見 ecpay-logistics/service.ts 開頭的同一句說明）。
 */
class NeverlandCouponWalletModuleService extends MedusaService({
  CouponWalletEntry,
}) {
  async findByCustomerAndPromotion(
    customerId: string,
    promotionId: string
  ): Promise<Record<string, unknown> | null> {
    const rows = (await this.listCouponWalletEntries({
      customer_id: customerId,
      promotion_id: promotionId,
    })) as unknown as Record<string, unknown>[]

    return rows[0] ?? null
  }

  async issueWalletEntry(
    input: CreateWalletEntryInput
  ): Promise<Record<string, unknown>> {
    const created = await this.createCouponWalletEntries([
      {
        customer_id: input.customerId,
        promotion_id: input.promotionId,
        code: input.code,
        description: input.description,
        source: input.source,
        issued_by: input.issuedBy ?? null,
        claimed_at: input.claimedAt ?? new Date(),
        used_at: null,
        order_id: null,
      },
    ])

    return (created as unknown as Record<string, unknown>[])[0]
  }

  async listByCustomer(
    customerId: string
  ): Promise<Record<string, unknown>[]> {
    return (await this.listCouponWalletEntries({
      customer_id: customerId,
    })) as unknown as Record<string, unknown>[]
  }

  async markUsed(
    id: string,
    values: { orderId: string; usedAt: Date }
  ): Promise<void> {
    await this.updateCouponWalletEntries({
      selector: { id },
      data: { order_id: values.orderId, used_at: values.usedAt },
    })
  }

  /**
   * order.placed 訂閱者用：找出這個顧客名下某個代碼「還沒被標記使用」的
   * 錢包紀錄。故意在記憶體裡篩 used_at，不是直接在查詢條件裡傳
   * `used_at: null`——這個專案沒有查證過 Medusa 的 list 過濾器對「欄位值
   * 是 null」的語意（是真的產生 IS NULL，還是被當成「沒有這個條件」直接
   * 忽略），與其猜測，同一個顧客同一個代碼的紀錄數量本來就很少，記憶體
   * 篩選絕對夠用又保證正確。
   */
  async findUnusedByCustomerAndCode(
    customerId: string,
    code: string
  ): Promise<Record<string, unknown> | null> {
    const rows = (await this.listCouponWalletEntries({
      customer_id: customerId,
      code: code.toUpperCase(),
    })) as unknown as Array<Record<string, unknown> & { used_at: unknown }>

    return rows.find((row) => !row.used_at) ?? null
  }
}

export default NeverlandCouponWalletModuleService
