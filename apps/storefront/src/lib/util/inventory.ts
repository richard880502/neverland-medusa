import { HttpTypes } from "@medusajs/types"

/** 客人在商品頁、購物車一次最多能選的件數；有管庫存的規格再跟庫存取較小的。 */
export const MAX_SHOPPER_QUANTITY = 10

export const isVariantInStock = (
  variant: HttpTypes.StoreProductVariant | undefined
) =>
  !!variant &&
  (!variant.manage_inventory ||
    !!variant.allow_backorder ||
    (variant.inventory_quantity ?? 0) > 0)

/**
 * 這個規格現在最多能買幾件。不管庫存或預購的規格只受 MAX_SHOPPER_QUANTITY 限制；
 * 有管庫存的不會超過剩餘庫存。沒有規格或已售完回傳 0。
 */
export const maxPurchasableQuantity = (
  variant: HttpTypes.StoreProductVariant | undefined
) => {
  if (!variant) {
    return 0
  }

  if (!variant.manage_inventory || variant.allow_backorder) {
    return MAX_SHOPPER_QUANTITY
  }

  return Math.max(
    0,
    Math.min(variant.inventory_quantity ?? 0, MAX_SHOPPER_QUANTITY)
  )
}
