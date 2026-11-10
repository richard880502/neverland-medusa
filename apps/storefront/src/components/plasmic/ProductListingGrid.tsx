"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { Inter } from "next/font/google"
import { usePlasmicQueryData } from "@plasmicapp/query"
import { fetchProductListingPage } from "@lib/plasmic/medusa-fetch"

const inter = Inter({ subsets: ["latin"], display: "swap" })

type SortKey = "-created_at" | "created_at" | "title"

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "-created_at", label: "最新上架" },
  { value: "created_at", label: "上架時間：舊到新" },
  { value: "title", label: "名稱 A–Z" },
]

export type ProductListingGridProps = {
  /**
   * 留空的話會自動從目前網址的 /categories/[handle] 抓分類 handle；
   * /store 這類「全部商品」頁面就讓它維持空字串。
   * 這個 prop 主要是讓 Plasmic Studio 畫布預覽時可以手動指定分類。
   */
  categoryHandle: string
  limit: number
  /** 只用在沒有分類的頁面（/store）；分類頁一律顯示分類名稱。 */
  heading: string
}

const INK = "rgba(0, 0, 0, 0.81)"

export default function ProductListingGrid({
  categoryHandle,
  limit,
  heading,
}: ProductListingGridProps) {
  const params = useParams()
  const urlCategory = Array.isArray(params?.category)
    ? params.category.join("/")
    : undefined
  const handle = categoryHandle || urlCategory || ""

  const [page, setPage] = useState(1)
  const [sortBy, setSortBy] = useState<SortKey>("-created_at")
  const pageSize = limit || 20

  const { data, error } = usePlasmicQueryData(
    `product-listing-${handle}-${page}-${pageSize}-${sortBy}`,
    () => fetchProductListingPage(handle, page, pageSize, sortBy)
  )

  const totalPages = data ? Math.max(1, Math.ceil(data.count / pageSize)) : 1
  const title = data?.categoryName || (handle ? "" : heading || "Products")

  return (
    <div
      className={`${inter.className} px-5 small:px-10 pt-10 small:pt-14 pb-20 box-border`}
      // Plasmic 的頁面根容器會把子元素限制在置中的內容寬度，這裡讓列表自己滿版
      style={{
        color: INK,
        width: "100vw",
        maxWidth: "100vw",
        marginLeft: "calc(50% - 50vw)",
      }}
    >
      <h1 className="font-bold text-[34px] small:text-[48px] leading-none min-h-[1em]">
        {title}
      </h1>

      <div className="flex items-center justify-end gap-x-6 mt-10 small:mt-14 mb-8 text-[14px]">
        <span className="opacity-70">{data ? `${data.count} items` : " "}</span>
        <label className="relative flex items-center gap-x-1 cursor-pointer">
          <span>Sort</span>
          <span className="text-[10px]">▾</span>
          <select
            aria-label="排序"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as SortKey)
              setPage(1)
            }}
            className="absolute inset-0 opacity-0 cursor-pointer"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="py-20 text-center text-[14px] opacity-70">
          商品暫時無法載入，請重新整理頁面再試一次。
        </div>
      )}

      {!data && !error && (
        <ul className="grid grid-cols-2 xsmall:grid-cols-3 small:grid-cols-4 medium:grid-cols-5 gap-x-4 gap-y-12">
          {Array.from({ length: 10 }).map((_, i) => (
            <li key={i}>
              <div className="w-full aspect-[4/5] bg-[#f5f5f4] animate-pulse" />
            </li>
          ))}
        </ul>
      )}

      {data && data.products.length === 0 && (
        <div className="py-20 text-center text-[14px] opacity-70">
          目前沒有商品
        </div>
      )}

      {data && data.products.length > 0 && (
        <>
          <ul className="grid grid-cols-2 xsmall:grid-cols-3 small:grid-cols-4 medium:grid-cols-5 gap-x-4 gap-y-12">
            {data.products.map((product) => (
              <li key={product.id}>
                <a
                  href={`/tw/products/${product.handle}`}
                  className="group block"
                >
                  <div className="w-full aspect-[4/5] overflow-hidden bg-white">
                    {product.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.thumbnail}
                        alt={product.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#f5f5f4]" />
                    )}
                  </div>
                  <div className="mt-4 pr-4">
                    <p className="text-[15px] leading-[1.5] group-hover:underline underline-offset-4">
                      {product.title}
                    </p>
                    <p className="mt-0.5 text-[13px] leading-[1.6]">
                      {product.originalPrice && (
                        <span className="mr-2 line-through opacity-50">
                          {product.originalPrice}
                        </span>
                      )}
                      {product.price}
                    </p>
                  </div>
                </a>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-x-8 mt-20 text-[14px]">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1))
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                className="underline-offset-4 hover:underline disabled:opacity-25 disabled:no-underline"
              >
                ← Prev
              </button>
              <span className="opacity-70">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1))
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                className="underline-offset-4 hover:underline disabled:opacity-25 disabled:no-underline"
              >
                Next →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
