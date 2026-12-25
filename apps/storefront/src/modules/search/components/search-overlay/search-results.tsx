"use client"

import type { SearchResult } from "@lib/data/search"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Text } from "@modules/common/components/ui"
import PreviewPrice from "@modules/products/components/product-preview/price"
import Thumbnail from "@modules/products/components/thumbnail"
import WishlistButton from "@modules/wishlist/components/wishlist-button"
import type { SearchStatus } from "./use-product-search"

export default function SearchResults({
  status,
  result,
  onNavigate,
}: {
  status: SearchStatus
  result: SearchResult | null
  onNavigate: () => void
}) {
  if (status === "idle") {
    return (
      <p className="text-[13px] text-ui-fg-subtle" aria-live="polite">
        輸入商品名稱、款式或顏色
      </p>
    )
  }

  if (status === "error") {
    return (
      <p className="text-[13px] text-ui-fg-subtle" aria-live="polite">
        搜尋暫時無法使用，請稍後再試。
      </p>
    )
  }

  // 上一次沒有結果（或還沒搜尋過）時，等待中顯示文字，不留一片空白
  if (status === "loading" && (!result || result.hits.length === 0)) {
    return (
      <p className="text-[13px] text-ui-fg-subtle" aria-live="polite">
        搜尋中…
      </p>
    )
  }

  if (status === "done" && result && result.count === 0) {
    return (
      <p className="text-[13px] text-ui-fg-subtle" aria-live="polite">
        找不到「{result.query}」相關的商品，請換個關鍵字試試。
      </p>
    )
  }

  if (
    !result ||
    result.hits.length === 0 ||
    (status !== "done" && status !== "loading")
  ) {
    return null
  }

  const isLoading = status === "loading"

  return (
    <div>
      <p
        className="mb-4 text-[13px] text-ui-fg-subtle"
        aria-live="polite"
      >
        {`共找到 ${result.count} 件商品`}
        {result.count > result.hits.length &&
          `，顯示前 ${result.hits.length} 件，請輸入更精確的關鍵字`}
      </p>
      <ul
        className={`grid grid-cols-2 gap-x-4 gap-y-6 small:grid-cols-4 medium:grid-cols-6${isLoading ? " opacity-50 transition-opacity" : ""}`}
        data-testid="search-overlay-results"
        aria-busy={isLoading}
      >
        {result.hits.map((hit) => (
          <li key={hit.id} className="relative">
            <WishlistButton
              productId={hit.id}
              trackItem={{
                id: hit.trackId,
                name: hit.title,
                price: hit.price?.calculated_price_number ?? 0,
                quantity: 1,
              }}
              className="absolute right-2 top-2 z-[2]"
            />
            <LocalizedClientLink
              href={`/products/${hit.handle}`}
              onClick={onNavigate}
              className="group block"
            >
              <Thumbnail
                thumbnail={hit.thumbnail}
                alt={hit.title}
                size="full"
              />
              <Text className="mt-2 line-clamp-2 text-[13px] text-ink">
                {hit.title}
              </Text>
              {hit.price && (
                <div className="mt-0.5 flex items-center gap-x-2 text-[13px]">
                  <PreviewPrice price={hit.price} />
                </div>
              )}
            </LocalizedClientLink>
          </li>
        ))}
      </ul>
    </div>
  )
}
