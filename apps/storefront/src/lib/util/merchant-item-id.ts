/**
 * Google Merchant Center／廣告追蹤共用的商品編號。
 * 沿用正式站 Google for WooCommerce 的格式（gla_<WooCommerce 編號>），
 * 切換網站後 Merchant Center 的商品紀錄與補充資料才接得上。
 */
type IdVariant = { id: string; metadata?: Record<string, unknown> | null }
type IdProduct = {
  id: string
  metadata?: Record<string, unknown> | null
  variants?: unknown[] | null
}

export function merchantItemId(variant: IdVariant, product: IdProduct): string {
  const wcVariationId = variant.metadata?.wc_variation_id
  if (wcVariationId) return `gla_${wcVariationId}`
  const wcPostId = product.metadata?.wc_post_id
  if (wcPostId && (product.variants?.length ?? 0) <= 1) return `gla_${wcPostId}`
  return variant.id
}

export function merchantGroupId(product: IdProduct): string {
  const wcPostId = product.metadata?.wc_post_id
  return wcPostId ? `gla_${wcPostId}` : product.id
}
