import { fetchProductListing } from "./medusa-fetch"
import { productListingQueryKey } from "./listing-query"

/**
 * 伺服器端預先抓商品列表，讓 ProductListingGrid 的 usePlasmicQueryData 直接
 * 從 prefetchedQueryData 拿到資料，商品在 HTML 裡就有了，瀏覽器不用再打
 * /store/products。只有在真的抓到商品時才寫入快取鍵：後端暫時掛掉或回空
 * 清單時回傳 {}，避免把空的（或失敗的）結果凍結進靜態快取裡，這種情況就
 * 讓用戶端自己再抓一次。
 */
export async function prefetchProductListing(
  handle: string
): Promise<Record<string, unknown>> {
  try {
    const result = await fetchProductListing(handle, "default")
    if (result.products.length === 0) {
      return {}
    }
    return { [productListingQueryKey(handle, "default")]: result }
  } catch (error) {
    console.error("[prefetchProductListing]", handle, error)
    return {}
  }
}
