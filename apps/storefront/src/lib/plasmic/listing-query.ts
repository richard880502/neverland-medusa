import type { ProductListingSortKey } from "./medusa-fetch"

/** usePlasmicQueryData 的快取鍵；伺服器預先抓資料時必須用同一個鍵才對得上 */
export function productListingQueryKey(
  handle: string,
  sortBy: ProductListingSortKey
): string {
  return `product-listing-${handle}-${sortBy}`
}
