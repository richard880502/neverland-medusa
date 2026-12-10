import { HttpTypes } from "@medusajs/types"
import { getProductPrice } from "@lib/util/get-product-price"
import { convertToLocale } from "@lib/util/money"

// Client-side fetch helpers for Plasmic code components (rendered in the
// Studio canvas and in the published site's browser bundle), mirroring
// `src/lib/puck/config.tsx`'s server-side helpers but kept separate since
// Plasmic code components always run client-side via `usePlasmicQueryData`.
const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""
const STORE_HEADERS = { "x-publishable-api-key": PUBLISHABLE_KEY }

type VariantWithCalculatedPrice = HttpTypes.StoreProductVariant & {
  calculated_price?: {
    calculated_amount: number
    currency_code: string
  }
}

export type MedusaPlasmicProduct = {
  id: string
  title: string
  handle: string
  thumbnail: string | null
  price: string | null
  /** 最高價變體，僅在嚴格高於最低價時才有值（用於價格區間） */
  priceMax: string | null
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

  // 忽略沒有計算價的變體，取最貴者
  const priced = (product.variants ?? []) as VariantWithCalculatedPrice[]
  const priciest = priced.reduce<VariantWithCalculatedPrice | null>(
    (acc, variant) => {
      if (!acc) {
        return variant
      }
      return (variant.calculated_price?.calculated_amount ?? 0) >
        (acc.calculated_price?.calculated_amount ?? 0)
        ? variant
        : acc
    },
    null
  )

  const maxAmount = priciest?.calculated_price?.calculated_amount
  const maxCurrency = priciest?.calculated_price?.currency_code
  const priceMax =
    typeof maxAmount === "number" &&
    maxCurrency &&
    typeof cheapest?.calculated_price_number === "number" &&
    maxAmount > cheapest.calculated_price_number
      ? convertToLocale({ amount: maxAmount, currency_code: maxCurrency })
      : null

  return {
    id: product.id!,
    title: product.title!,
    handle: product.handle!,
    thumbnail: product.thumbnail ?? null,
    price: cheapest?.calculated_price ?? null,
    priceMax,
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
  limit = 4,
  offset = 0
): Promise<MedusaPlasmicProduct[]> {
  return fetchProducts(`order=-created_at&limit=${limit}&offset=${offset}`)
}

export type MedusaPlasmicProductPage = {
  products: MedusaPlasmicProduct[]
  count: number
  categoryName?: string | null
}

async function fetchCategoryByHandle(
  handle: string
): Promise<{ id: string; name: string } | null> {
  const res = await fetch(
    `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
      handle
    )}&fields=id,name`,
    { headers: STORE_HEADERS }
  )
  return (await res.json()).product_categories?.[0] ?? null
}

async function fetchProductsPage(
  queryString: string
): Promise<MedusaPlasmicProductPage> {
  const region = await fetchRegion()
  if (!region) {
    return { products: [], count: 0 }
  }

  const res = await fetch(
    `${BACKEND_URL}/store/products?region_id=${region.id}&fields=id,title,handle,thumbnail,*variants.calculated_price&${queryString}`,
    { headers: STORE_HEADERS }
  )
  const json = await res.json()
  const products = (json.products ?? []) as HttpTypes.StoreProduct[]

  return { products: products.map(toPlasmicProduct), count: json.count ?? 0 }
}

/**
 * `categoryHandle` 空字串代表「全部商品」（對應 /store 頁），
 * 跟首頁的 `fetchCategoryProducts` 不一樣──那邊空字串就直接回傳空陣列。
 */
export async function fetchProductListingPage(
  categoryHandle: string,
  page: number,
  limit: number,
  sortBy: "created_at" | "-created_at" | "title" = "-created_at"
): Promise<MedusaPlasmicProductPage> {
  const offset = Math.max(0, page - 1) * limit
  const order = sortBy === "title" ? "title" : sortBy === "created_at" ? "created_at" : "-created_at"
  const base = `limit=${limit}&offset=${offset}&order=${order}`

  if (!categoryHandle) {
    return fetchProductsPage(base)
  }

  const category = await fetchCategoryByHandle(categoryHandle)
  if (!category) {
    return { products: [], count: 0 }
  }

  const result = await fetchProductsPage(
    `category_id[]=${category.id}&${base}`
  )
  return { ...result, categoryName: category.name }
}
