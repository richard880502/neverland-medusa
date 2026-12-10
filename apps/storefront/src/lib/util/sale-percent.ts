import { HttpTypes } from "@medusajs/types"

type SaleCalculatedPrice = {
  calculated_amount?: number | null
  original_amount?: number | null
  calculated_price?: { price_list_type?: string | null } | null
}

/**
 * 正式站（WooCommerce＋OceanWP）的特價標籤數字：各規格中最大的折扣百分比。
 * 只算 Medusa 特價價目表（price_list_type = sale）且特價低於原價的規格；沒有就回傳 null。
 */
export function getSalePercent(
  product: Pick<HttpTypes.StoreProduct, "variants">
): number | null {
  let best = 0
  for (const variant of product.variants ?? []) {
    const price = (variant as unknown as { calculated_price?: SaleCalculatedPrice })
      .calculated_price
    if (price?.calculated_price?.price_list_type !== "sale") continue
    const original = price.original_amount ?? 0
    const calculated = price.calculated_amount ?? 0
    if (original <= 0 || calculated >= original) continue
    best = Math.max(best, Math.round(((original - calculated) / original) * 100))
  }
  return best > 0 ? best : null
}
