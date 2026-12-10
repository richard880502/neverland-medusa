import { HttpTypes } from "@medusajs/types"
import { fetchRegion } from "./medusa-fetch"

// 給 Plasmic Studio 畫布用：在瀏覽器抓一個「預覽商品」，欄位跟正式商品頁
// （lib/data/products.ts 的 listProducts）一樣，積木才看得到真的圖片、價格、規格。
const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""

const PRODUCT_PAGE_FIELDS =
  "*variants.calculated_price,+variants.inventory_quantity,*variants.images,*variants.options,+metadata,+tags,*categories"

export type PreviewProductData = {
  product: HttpTypes.StoreProduct | null
  region: HttpTypes.StoreRegion | null
}

export async function fetchPreviewProduct(
  handle: string
): Promise<PreviewProductData> {
  const region = (await fetchRegion()) as HttpTypes.StoreRegion | null
  if (!handle || !region) {
    return { product: null, region }
  }
  const res = await fetch(
    `${BACKEND_URL}/store/products?handle=${encodeURIComponent(
      handle
    )}&region_id=${region.id}&fields=${encodeURIComponent(PRODUCT_PAGE_FIELDS)}`,
    { headers: { "x-publishable-api-key": PUBLISHABLE_KEY } }
  )
  const product = ((await res.json()).products?.[0] ??
    null) as HttpTypes.StoreProduct | null
  return { product, region }
}
