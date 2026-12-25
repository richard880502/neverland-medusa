import { HttpTypes } from "@medusajs/types"
import { getProductPrice } from "@lib/util/get-product-price"
import { convertToLocale } from "@lib/util/money"
import { getSalePercent } from "@lib/util/sale-percent"
import { STORE_DATA_REVALIDATE_SECONDS } from "@lib/util/store-data-cache"
import { isVariantInStock } from "@lib/util/inventory"
import { isPreorderOnly } from "@lib/util/preorder"
import { merchantGroupId } from "@lib/util/merchant-item-id"

// Client-side fetch helpers for Plasmic code components (rendered in the
// Studio canvas and in the published site's browser bundle), mirroring
// `src/lib/puck/config.tsx`'s server-side helpers but kept separate since
// Plasmic code components always run client-side via `usePlasmicQueryData`.
const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""
const STORE_HEADERS = { "x-publishable-api-key": PUBLISHABLE_KEY }
// 這些函式也會在伺服器端預先抓商品列表（prefetch-product-listing.ts），
// 靜態頁裡的 fetch 沒設到期會被永久快取，所以統一帶到期時間；瀏覽器會忽略 next 選項。
const STORE_FETCH_INIT = {
  headers: STORE_HEADERS,
  next: { revalidate: STORE_DATA_REVALIDATE_SECONDS },
}
// 商品查詢固定欄位：含庫存（含是否可預購）、metadata（wc_menu_order）與建立時間
const PRODUCT_FIELDS =
  "id,title,handle,thumbnail,created_at,*variants.calculated_price,+variants.inventory_quantity,+variants.manage_inventory,+variants.allow_backorder,+metadata"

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
  /** 最低價的數字，供價格排序用；無計算價時為 null */
  priceNumber: number | null
  /** 沒有任何規格買得到才算完售（可預購也算買得到） */
  soldOut: boolean
  /** 買得到的規格全都是預購（docs/preorder.md） */
  preorder: boolean
  /** 特價標籤的折扣百分比（例如 15），沒有特價為 null */
  salePercent: number | null
  /** 選單順序，取自 metadata.wc_menu_order */
  menuOrder: number | null
  createdAt: string
  /** 追蹤事件用的商品編號（跟商品頁 view_item 同一個） */
  trackId: string
}

/** 庫存欄位型別放寬，避免不同 Medusa 版本型別差異 */
type VariantWithInventory = HttpTypes.StoreProductVariant & {
  inventory_quantity?: number
  manage_inventory?: boolean
}

/** wc_menu_order 可能是數字或數字字串 */
function parseMenuOrder(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export async function fetchRegion() {
  const res = await fetch(`${BACKEND_URL}/store/regions`, STORE_FETCH_INIT)
  return (await res.json()).regions?.[0] ?? null
}

export async function fetchCategoryIdByHandle(
  handle: string
): Promise<string | null> {
  const res = await fetch(
    `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
      handle
    )}&fields=id`,
    STORE_FETCH_INIT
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

  const variants = (product.variants ?? []) as VariantWithInventory[]
  // 沒有任何規格買得到（可預購也算買得到）才算完售
  const soldOut = variants.length > 0 && !variants.some(isVariantInStock)
  const preorder = isPreorderOnly(variants)

  return {
    id: product.id!,
    title: product.title!,
    handle: product.handle!,
    thumbnail: product.thumbnail ?? null,
    price: cheapest?.calculated_price ?? null,
    priceMax,
    originalPrice:
      cheapest?.price_type === "sale" ? cheapest.original_price : null,
    priceNumber:
      typeof cheapest?.calculated_price_number === "number"
        ? cheapest.calculated_price_number
        : null,
    soldOut,
    preorder,
    salePercent: getSalePercent(product),
    menuOrder: parseMenuOrder(
      (product.metadata as Record<string, unknown> | undefined)
        ?.wc_menu_order
    ),
    createdAt: product.created_at ?? "",
    trackId: merchantGroupId({ id: product.id!, metadata: product.metadata }),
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
    `${BACKEND_URL}/store/products?region_id=${region.id}&fields=${PRODUCT_FIELDS}&${queryString}`,
    STORE_FETCH_INIT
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

/** 依編號抓商品時，一個請求最多帶幾個編號 */
const PRODUCTS_BY_ID_BATCH_SIZE = 50

/**
 * 依商品編號抓商品，順序照傳進來的編號（我的最愛頁用，最新收藏的在前）。
 * 已下架或刪除的商品後端不會回傳，直接略過。
 */
export async function fetchProductsByIds(
  ids: string[]
): Promise<MedusaPlasmicProduct[]> {
  if (ids.length === 0) {
    return []
  }

  // 編號放在網址裡，一次太多網址會過長，所以分批抓
  const batches: string[][] = []
  for (let i = 0; i < ids.length; i += PRODUCTS_BY_ID_BATCH_SIZE) {
    batches.push(ids.slice(i, i + PRODUCTS_BY_ID_BATCH_SIZE))
  }

  const products = (
    await Promise.all(
      batches.map((batch) =>
        fetchProducts(
          [
            ...batch.map((id) => `id[]=${encodeURIComponent(id)}`),
            `limit=${batch.length}`,
          ].join("&")
        )
      )
    )
  ).flat()
  const byId = new Map(products.map((product) => [product.id, product]))

  return ids.flatMap((id) => byId.get(id) ?? [])
}

export async function fetchLatestProducts(
  limit = 4,
  offset = 0
): Promise<MedusaPlasmicProduct[]> {
  return fetchProducts(`order=-created_at&limit=${limit}&offset=${offset}`)
}

/**
 * 商品頁的相關商品：同分類優先，無分類時退回最新商品。
 * 多抓 1 筆再剔除自身，避免剔除後不足 limit 筆。
 */
export async function fetchRelatedProducts(
  productId: string,
  categoryIds: string[],
  limit: number
): Promise<MedusaPlasmicProduct[]> {
  const parts = [`limit=${limit + 1}`, "is_giftcard=false"]

  if (categoryIds.length > 0) {
    for (const id of categoryIds) {
      parts.push(`category_id[]=${encodeURIComponent(id)}`)
    }
  } else {
    parts.push("order=-created_at")
  }

  const products = await fetchProducts(parts.join("&"))

  return products.filter((p) => p.id !== productId).slice(0, limit)
}

export type MedusaPlasmicProductPage = {
  products: MedusaPlasmicProduct[]
  count: number
  categoryName?: string | null
  categoryDescription?: string | null
  pageTitle?: string | null
}

type PlasmicCategory = {
  id: string
  name: string
  description?: string | null
  pageTitle?: string | null
}

async function fetchCategoryByHandle(
  handle: string
): Promise<PlasmicCategory | null> {
  const res = await fetch(
    `${BACKEND_URL}/store/product-categories?handle=${encodeURIComponent(
      handle
    )}&fields=id,name,description,+metadata`,
    STORE_FETCH_INIT
  )
  const category = (await res.json()).product_categories?.[0]
  if (!category) {
    return null
  }

  const metadata = category.metadata as Record<string, unknown> | undefined
  const rawTitle = metadata?.page_title
  const pageTitle =
    typeof rawTitle === "string" && rawTitle.trim() !== "" ? rawTitle : null

  return {
    id: category.id,
    name: category.name,
    description: category.description ?? null,
    pageTitle,
  }
}

async function fetchProductsPage(
  queryString: string
): Promise<MedusaPlasmicProductPage> {
  const region = await fetchRegion()
  if (!region) {
    return { products: [], count: 0 }
  }

  const res = await fetch(
    `${BACKEND_URL}/store/products?region_id=${region.id}&fields=${PRODUCT_FIELDS}&${queryString}`,
    STORE_FETCH_INIT
  )
  const json = await res.json()
  const products = (json.products ?? []) as HttpTypes.StoreProduct[]

  return { products: products.map(toPlasmicProduct), count: json.count ?? 0 }
}

export type ProductListingSortKey =
  | "default"
  | "latest"
  | "price_asc"
  | "price_desc"

/** 用戶端排序：default 依選單順序，其餘依建立時間或價格 */
function sortListingProducts(
  products: MedusaPlasmicProduct[],
  sortBy: ProductListingSortKey
): MedusaPlasmicProduct[] {
  const list = [...products]

  if (sortBy === "latest") {
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  if (sortBy === "price_asc" || sortBy === "price_desc") {
    const direction = sortBy === "price_asc" ? 1 : -1
    return list.sort((a, b) => {
      if (a.priceNumber === null || b.priceNumber === null) {
        if (a.priceNumber === b.priceNumber) {
          return 0
        }
        return a.priceNumber === null ? 1 : -1
      }
      return (a.priceNumber - b.priceNumber) * direction
    })
  }

  // default：menuOrder 由小到大（null 最後），同順序再依建立時間新到舊
  return list.sort((a, b) => {
    if (a.menuOrder === null || b.menuOrder === null) {
      if (a.menuOrder === b.menuOrder) {
        return b.createdAt.localeCompare(a.createdAt)
      }
      return a.menuOrder === null ? 1 : -1
    }
    if (a.menuOrder !== b.menuOrder) {
      return a.menuOrder - b.menuOrder
    }
    return b.createdAt.localeCompare(a.createdAt)
  })
}

/**
 * 一次抓完整個分類的商品（limit=200），排序與分頁都在用戶端處理。
 * `categoryHandle` 空字串代表「全部商品」（對應 /store 頁），
 * 跟首頁的 `fetchCategoryProducts` 不一樣──那邊空字串就直接回傳空陣列。
 */
export async function fetchProductListing(
  categoryHandle: string,
  sortBy: ProductListingSortKey = "default"
): Promise<MedusaPlasmicProductPage> {
  const base = "limit=200"

  if (!categoryHandle) {
    const result = await fetchProductsPage(base)
    return {
      ...result,
      products: sortListingProducts(result.products, sortBy),
    }
  }

  const category = await fetchCategoryByHandle(categoryHandle)
  if (!category) {
    return { products: [], count: 0 }
  }

  const result = await fetchProductsPage(`category_id[]=${category.id}&${base}`)
  return {
    ...result,
    products: sortListingProducts(result.products, sortBy),
    categoryName: category.name,
    categoryDescription: category.description ?? null,
    pageTitle: category.pageTitle ?? null,
  }
}

/** 舊 API 保留：只是新結果的切片，避免其他元件壞掉 */
export async function fetchProductListingPage(
  categoryHandle: string,
  page: number,
  limit: number,
  sortBy: "created_at" | "-created_at" | "title" = "-created_at"
): Promise<MedusaPlasmicProductPage> {
  const key: ProductListingSortKey =
    sortBy === "-created_at" ? "latest" : "default"
  const result = await fetchProductListing(categoryHandle, key)
  const start = Math.max(0, page - 1) * limit
  return {
    ...result,
    products: result.products.slice(start, start + limit),
  }
}
