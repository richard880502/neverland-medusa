"use client"

import { useState, type CSSProperties } from "react"
import { useParams } from "next/navigation"
import { usePlasmicQueryData } from "@plasmicapp/query"
import {
  fetchProductListing,
  type ProductListingSortKey,
} from "@lib/plasmic/medusa-fetch"
import { decodeHandleSegments } from "@lib/util/decode-handle"
import { productListingQueryKey } from "@lib/plasmic/listing-query"
import {
  CardStyleProps,
  FULL_BLEED,
  ProductCard,
  ProductGrid,
} from "./shared"

type SortKey = ProductListingSortKey

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "default", label: "預設排序" },
  { value: "latest", label: "依最新項目排序" },
  { value: "price_asc", label: "依價格排序:低至高" },
  { value: "price_desc", label: "依價格排序:高至低" },
]

type ViewKey = number | "all"

const VIEW_OPTIONS: { value: ViewKey; label: string }[] = [
  { value: 12, label: "12" },
  { value: 24, label: "24" },
  { value: "all", label: "ALL" },
]

/** 頁碼太多時只顯示相鄰頁，中間用省略號 */
function pageItems(total: number, current: number): (number | "gap")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  const items: (number | "gap")[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) {
    items.push("gap")
  }
  for (let p = start; p <= end; p += 1) {
    items.push(p)
  }
  if (end < total - 1) {
    items.push("gap")
  }
  items.push(total)
  return items
}

export type ProductListingGridProps = CardStyleProps & {
  /**
   * 留空的話會自動從目前網址的 /categories/[handle] 抓分類 handle；
   * /store 這類「全部商品」頁面就讓它維持空字串。
   */
  categoryHandle: string
  limit: number
  /** 只用在沒有分類的頁面（/store）；分類頁一律顯示分類名稱。 */
  heading: string
  headingSize?: number
  columns?: number
  gap?: number
  textColor?: string
  showCount?: boolean
  showSort?: boolean
}

export default function ProductListingGrid({
  categoryHandle,
  heading,
  columns = 5,
  gap = 20,
  textColor = "#202020",
  showSort = true,
  imageAspect = "1/1",
  titleSize = 13,
  priceSize = 13,
  boldPrice = true,
  ...card
}: ProductListingGridProps) {
  const params = useParams()
  // 中文分類網址（例如「期間sale」）拿到的是編碼過的字串，要先解開
  const urlCategory = Array.isArray(params?.category)
    ? decodeHandleSegments(params.category).join("/")
    : undefined
  const handle = categoryHandle || urlCategory || ""

  const [page, setPage] = useState(1)
  const [view, setView] = useState<ViewKey>(12)
  const [sortBy, setSortBy] = useState<SortKey>("default")

  // 資料只跟 handle 與排序有關，每頁數量與分頁都在用戶端處理
  const { data, error } = usePlasmicQueryData(
    productListingQueryKey(handle, sortBy),
    () => fetchProductListing(handle, sortBy)
  )

  const total = data?.products.length ?? 0
  const pageSize = view === "all" ? Math.max(1, total) : view
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.min(Math.max(1, page), totalPages)
  const visible = data
    ? data.products.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : []

  const title = handle
    ? data?.pageTitle || data?.categoryName || ""
    : heading || "全部商品"

  const changePage = (next: number) => {
    setPage(Math.min(Math.max(1, next), totalPages))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const aspect = imageAspect.replace("/", " / ")

  const pageButtonStyle = (active: boolean): CSSProperties => ({
    width: 34,
    height: 34,
    border: "1px solid #e6e6e6",
    fontSize: 13,
    lineHeight: "32px",
    background: active ? "#333" : "#ffffff",
    color: active ? "#ffffff" : "#333",
  })

  return (
    <div
      className="box-border px-4 pt-6 pb-[60px] small:px-10 small:pt-10 small:pb-20"
      style={{
        ...FULL_BLEED,
        fontFamily: "Arial, sans-serif",
        color: textColor,
      }}
    >
      <h1
        style={{
          fontFamily: "Arial, sans-serif",
          fontSize: 24,
          fontWeight: 700,
          color: "#292929",
          textAlign: "left",
          margin: "0 0 20px",
        }}
      >
        {title}
      </h1>

      {data?.categoryDescription ? (
        <p
          style={{
            fontSize: 13,
            color: "#333",
            lineHeight: 1.8,
            margin: "0 0 30px",
          }}
        >
          {data.categoryDescription}
        </p>
      ) : null}

      {showSort ? (
        <div
          className="flex flex-wrap items-center justify-end gap-x-5 mb-[30px] text-[12px] uppercase"
          style={{ color: "#777" }}
        >
          <span>VIEW:</span>
          {VIEW_OPTIONS.map((option, index) => (
            <span
              key={String(option.value)}
              className="flex items-center gap-x-5"
            >
              {index > 0 ? <span>/</span> : null}
              <button
                type="button"
                onClick={() => {
                  setView(option.value)
                  setPage(1)
                }}
                className="cursor-pointer uppercase"
                style={{
                  color: view === option.value ? "#333" : "#777",
                  textDecoration: view === option.value ? "underline" : "none",
                }}
              >
                {option.label}
              </button>
            </span>
          ))}
          <select
            aria-label="排序"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as SortKey)
              setPage(1)
            }}
            className="cursor-pointer"
            style={{
              width: 227,
              height: 34,
              border: "1px solid #e6e6e6",
              borderRadius: 0,
              padding: "0 10px",
              fontSize: 13,
              color: "#333",
              background: "#ffffff",
            }}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {error ? (
        <div className="py-20 text-center text-[14px] opacity-70">
          商品暫時無法載入，請重新整理頁面再試一次。
        </div>
      ) : null}

      {!data && !error ? (
        <ProductGrid columns={columns} gap={gap} rowGap={40}>
          {Array.from({ length: columns * 2 }).map((_, i) => (
            <li key={i}>
              <div
                className="w-full bg-[#f5f5f4] animate-pulse"
                style={{ aspectRatio: aspect }}
              />
            </li>
          ))}
        </ProductGrid>
      ) : null}

      {data && data.products.length === 0 ? (
        <div className="py-20 text-center text-[14px] opacity-70">
          目前沒有商品
        </div>
      ) : null}

      {data && visible.length > 0 ? (
        <>
          <ProductGrid columns={columns} gap={gap} rowGap={40}>
            {visible.map((product) => (
              <li key={product.id}>
                <ProductCard
                  product={product}
                  imageAspect={imageAspect}
                  titleSize={titleSize}
                  priceSize={priceSize}
                  boldPrice={boldPrice}
                  {...card}
                />
              </li>
            ))}
          </ProductGrid>

          {totalPages > 1 ? (
            <div className="flex items-center justify-center gap-x-2 mt-[50px]">
              <button
                type="button"
                aria-label="上一頁"
                className="rounded-rounded"
                disabled={currentPage <= 1}
                onClick={() => changePage(currentPage - 1)}
                style={{
                  ...pageButtonStyle(false),
                  color: currentPage <= 1 ? "#aaaaaa" : "#333",
                  cursor: currentPage <= 1 ? "default" : "pointer",
                }}
              >
                ‹
              </button>
              {pageItems(totalPages, currentPage).map((item, index) =>
                item === "gap" ? (
                  <span
                    key={`gap-${index}`}
                    className="px-1 text-[13px]"
                    style={{ color: "#777" }}
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    className="rounded-rounded"
                    onClick={() => changePage(item)}
                    style={{ ...pageButtonStyle(item === currentPage), cursor: "pointer" }}
                  >
                    {item}
                  </button>
                )
              )}
              <button
                type="button"
                aria-label="下一頁"
                className="rounded-rounded"
                disabled={currentPage >= totalPages}
                onClick={() => changePage(currentPage + 1)}
                style={{
                  ...pageButtonStyle(false),
                  color: currentPage >= totalPages ? "#aaaaaa" : "#333",
                  cursor: currentPage >= totalPages ? "default" : "pointer",
                }}
              >
                ›
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
