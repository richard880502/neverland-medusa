import { HttpTypes } from "@medusajs/types"
import { merchantGroupId, merchantItemId } from "@lib/util/merchant-item-id"
import { getTransactionId } from "@lib/util/order-code"
import type { TrackItem } from "./events"

const variantLabel = (variant?: { title?: string | null } | null) =>
  variant?.title && variant.title !== "Default variant" ? variant.title : null

/** 商品頁 view_item：用商品（群組）編號，價格取最低價 */
export function productToTrackItem(
  product: HttpTypes.StoreProduct
): TrackItem {
  const prices = (product.variants ?? [])
    .map((v) => v.calculated_price?.calculated_amount)
    .filter((n): n is number => typeof n === "number")
  return {
    id: merchantGroupId(product),
    name: product.title,
    price: prices.length ? Math.min(...prices) : 0,
    quantity: 1,
  }
}

/** 加入購物車：用選到的規格編號 */
export function variantToTrackItem(
  product: HttpTypes.StoreProduct,
  variant: HttpTypes.StoreProductVariant,
  quantity = 1
): TrackItem {
  return {
    id: merchantItemId(variant, product),
    name: product.title,
    price: variant.calculated_price?.calculated_amount ?? 0,
    quantity,
    variant: variantLabel(variant),
  }
}

type LineItem = HttpTypes.StoreCartLineItem | HttpTypes.StoreOrderLineItem

/** 購物車／訂單的品項 */
export function lineItemToTrackItem(item: LineItem): TrackItem {
  const product = item.product
    ? {
        id: item.product.id,
        metadata: item.product.metadata,
        variants: null,
      }
    : { id: item.product_id ?? item.id }
  const variant = {
    id: item.variant_id ?? item.id,
    metadata: item.variant?.metadata,
  }
  return {
    id: merchantItemId(variant, product),
    name: item.product_title ?? item.title,
    price: item.unit_price,
    quantity: item.quantity,
    variant: variantLabel(item.variant),
  }
}

/** 訂單確認頁的 purchase 資料（金額單位：元） */
export function orderToPurchaseData(order: HttpTypes.StoreOrder) {
  return {
    orderId: order.id,
    transactionId: getTransactionId(order),
    value: order.total,
    analyticsValue: order.item_total - order.item_tax_total,
    shipping: order.shipping_total ?? 0,
    tax: order.tax_total ?? 0,
    items: (order.items ?? []).map(lineItemToTrackItem),
  }
}
