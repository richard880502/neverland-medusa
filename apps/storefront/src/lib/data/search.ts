"use server"

// 浮動搜尋視窗用的伺服器動作，只回傳顯示需要的欄位。

import { listProducts } from "@lib/data/products"
import { getProductPrice } from "@lib/util/get-product-price"
import { merchantGroupId } from "@lib/util/merchant-item-id"
import {
  normalizeSearchQuery,
  SEARCH_RESULT_LIMIT,
} from "@lib/util/search"
import { VariantPrice } from "types/global"

export type SearchHit = {
  id: string
  handle: string
  title: string
  thumbnail: string | null
  price: VariantPrice | null
  /** 追蹤事件用的商品編號（跟商品頁 view_item 同一個） */
  trackId: string
}

export type SearchResult = {
  /** 整理後的關鍵字 */
  query: string
  /** 符合的商品總數（可能多於 hits 的數量） */
  count: number
  hits: SearchHit[]
}

export async function searchProducts(
  countryCode: string,
  rawQuery: string
): Promise<SearchResult> {
  const query = normalizeSearchQuery(rawQuery)

  if (!/^[a-z]{2}$/.test(countryCode) || !query) {
    return { query, count: 0, hits: [] }
  }

  const { response } = await listProducts({
    countryCode,
    queryParams: { q: query, limit: SEARCH_RESULT_LIMIT },
  })

  const hits: SearchHit[] = []

  for (const product of response.products) {
    if (!product.id || !product.handle) continue

    hits.push({
      id: product.id,
      handle: product.handle,
      title: product.title ?? "",
      thumbnail: product.thumbnail || product.images?.[0]?.url || null,
      price: getProductPrice({ product }).cheapestPrice ?? null,
      trackId: merchantGroupId({ id: product.id, metadata: product.metadata }),
    })
  }

  return { query, count: response.count, hits }
}
