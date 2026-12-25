import { MedusaService } from "@medusajs/framework/utils"

import WishlistItem from "./models/wishlist-item"
import { WISHLIST_MAX_ITEMS } from "./lib/limits"

export type AddWishlistProductResult = "added" | "exists" | "limit_reached"

// MedusaService 的 list 方法預設只回傳前 15 筆，因此所有查詢都要明確帶入 take
class NeverlandWishlistModuleService extends MedusaService({ WishlistItem }) {
  async listProductIds(customerId: string): Promise<string[]> {
    const rows = (await this.listWishlistItems(
      { customer_id: customerId },
      { take: WISHLIST_MAX_ITEMS, order: { created_at: "DESC" } }
    )) as unknown as Array<{ product_id: string }>

    return rows.map((row) => row.product_id)
  }

  async addProduct(
    customerId: string,
    productId: string
  ): Promise<AddWishlistProductResult> {
    const existing = await this.findRow(customerId, productId)
    if (existing) {
      return "exists"
    }

    const [, count] = await this.listAndCountWishlistItems(
      { customer_id: customerId },
      { take: 1 }
    )
    if (count >= WISHLIST_MAX_ITEMS) {
      return "limit_reached"
    }

    try {
      await this.createWishlistItems([
        { customer_id: customerId, product_id: productId },
      ])
      return "added"
    } catch (error) {
      // 連續兩次點擊可能同時通過檢查，後插入的資料會觸發唯一索引
      const concurrent = await this.findRow(customerId, productId)
      if (concurrent) {
        return "exists"
      }
      throw error
    }
  }

  async removeProduct(customerId: string, productId: string): Promise<void> {
    const row = await this.findRow(customerId, productId)
    if (row) {
      await this.deleteWishlistItems([row.id])
    }
  }

  async countByProduct(productId: string): Promise<number> {
    const [, count] = await this.listAndCountWishlistItems(
      { product_id: productId },
      { take: 1 }
    )
    return count
  }

  async removeAllForCustomer(customerId: string): Promise<number> {
    const rows = (await this.listWishlistItems(
      { customer_id: customerId },
      { take: WISHLIST_MAX_ITEMS }
    )) as unknown as Array<{ id: string }>

    if (rows.length > 0) {
      await this.deleteWishlistItems(rows.map((row) => row.id))
    }
    return rows.length
  }

  private async findRow(
    customerId: string,
    productId: string
  ): Promise<{ id: string } | null> {
    const rows = (await this.listWishlistItems(
      { customer_id: customerId, product_id: productId },
      { take: 1 }
    )) as unknown as Array<{ id: string }>

    return rows[0] ?? null
  }
}

export default NeverlandWishlistModuleService
