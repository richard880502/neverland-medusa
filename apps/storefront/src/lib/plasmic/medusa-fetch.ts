import { HttpTypes } from "@medusajs/types"
import { getProductPrice } from "@lib/util/get-product-price"

// Client-side fetch helpers for Plasmic code components (rendered in the
// Studio canvas and in the published site's browser bundle), mirroring
// `src/lib/puck/config.tsx`'s server-side helpers but kept separate since
// Plasmic code components always run client-side via `usePlasmicQueryData`.
const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""
const STORE_HEADERS = { "x-publishable-api-key": PUBLISHABLE_KEY }

export type MedusaPlasmicProduct = {
  id: string
  title: string
  handle: string
  thumbnail: string | null
  price: string | null
  originalPrice: string | null
}

export async function fetchRegion() {
  const res = await fetch(`${BACKEND_URL}/store/regions`, {
    headers: STORE_HEADERS,
  })
  return (await res.json()).regions?.[0] ?? null
}

export async function fetchCategoryIdByHandle(
  handle: string
): Promise<string | null> {
  const res = await fetch(
    `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
      handle
    )}&fields=id`,
    { headers: STORE_HEADERS }
  )
  return (await res.json()).product_categories?.[0]?.id ?? null
}

function toPlasmicProduct(
  product: HttpTypes.StoreProduct
): MedusaPlasmicProduct {
  const cheapest = getProductPrice({ product }).cheapestPrice
  return {
    id: product.id!,
    title: product.title!,
    handle: product.handle!,
    thumbnail: product.thumbnail ?? null,
    price: cheapest?.calculated_price ?? null,
    originalPrice:
      cheapest?.price_type === "sale" ? cheapest.original_price : null,
  }
}

async function fetchProducts(
  queryString: string
): Promise<MedusaPlasmicProduct[]> {
  const region = await fetchRegion()
  if (!region) {
    return []
  }

  const res = await fetch(
    `${BACKEND_URL}/store/products?region_id=${region.id}&fields=id,title,handle,thumbnail,*variants.calculated_price&${queryString}`,
    { headers: STORE_HEADERS }
  )
  const products = (await res.json()).products as
    | HttpTypes.StoreProduct[]
    | undefined

  return (products ?? []).map(toPlasmicProduct)
}

export async function fetchCategoryProducts(
  categoryHandle: string,
  limit = 12
): Promise<MedusaPlasmicProduct[]> {
  if (!categoryHandle) {
    return []
  }

  const categoryId = await fetchCategoryIdByHandle(categoryHandle)
  if (!categoryId) {
    return []
  }

  return fetchProducts(`category_id[]=${categoryId}&limit=${limit}`)
}

export async function fetchLatestProducts(
  limit = 4
): Promise<MedusaPlasmicProduct[]> {
  return fetchProducts(`order=-created_at&limit=${limit}`)
}
