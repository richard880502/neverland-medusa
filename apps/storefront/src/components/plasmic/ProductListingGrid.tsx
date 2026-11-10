"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { usePlasmicQueryData } from "@plasmicapp/query"
import { fetchProductListingPage } from "@lib/plasmic/medusa-fetch"

export type ProductListingGridProps = {
  /**
   * 留空的話會自動從目前網址的 /categories/[handle] 抓分類 handle；
   * /store 這類「全部商品」頁面就讓它維持空字串。
   * 這個 prop 主要是讓 Plasmic Studio 畫布預覽時可以手動指定分類。
   */
  categoryHandle: string
  limit: number
  heading: string
}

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
  const pageSize = limit || 12

  const { data, error } = usePlasmicQueryData(
    `product-listing-${handle}-${page}-${pageSize}`,
    () => fetchProductListingPage(handle, page, pageSize)
  )

  const totalPages = data ? Math.max(1, Math.ceil(data.count / pageSize)) : 1

  return (
    <div
      className="max-w-[1200px] w-[calc(100%-40px)] mx-auto py-12 small:py-16"
      style={{ fontFamily: "Arial, sans-serif" }}
    >
      {heading && (
        <div className="mb-10 small:mb-12">
          <h1
            className="font-bold text-[28px] small:text-[34px] leading-[1.2] text-[#181818]"
            style={{ letterSpacing: "0.01em" }}
          >
            {heading}
          </h1>
          {!!data?.count && (
            <p className="mt-2 text-[13px] text-[#8a8a8a]">
              共 {data.count} 件商品
            </p>
          )}
        </div>
      )}

      {error && (
        <div className="text-ui-fg-error">載入商品失敗：{error.message}</div>
      )}

      {!data && !error && (
        <div className="text-ui-fg-muted">載入商品中…</div>
      )}

      {data && data.products.length === 0 && (
        <div className="text-ui-fg-muted">目前沒有商品</div>
      )}

      {data && data.products.length > 0 && (
        <>
          <ul className="grid grid-cols-2 small:grid-cols-4 gap-x-6 gap-y-10">
            {data.products.map((product) => (
              <li key={product.id}>
                <a
                  href={`/tw/products/${product.handle}`}
                  className="group block"
                >
                  {product.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.thumbnail}
                      alt={product.title}
                      className="w-full aspect-[29/34] object-cover bg-[#f3f3f1] transition-opacity duration-[250ms] group-hover:opacity-[0.84]"
                    />
                  ) : (
                    <div className="w-full aspect-[29/34] bg-[#f3f3f1]" />
                  )}
                  <div className="flex flex-col mt-3 gap-y-0.5">
                    <span className="text-[13px] text-[#202020]">
                      {product.title}
                    </span>
                    <div className="flex items-center gap-x-2">
                      {product.originalPrice && (
                        <span className="text-ui-fg-muted line-through text-small-regular">
                          {product.originalPrice}
                        </span>
                      )}
                      {product.price && (
                        <span className="text-[#202020] font-bold">
                          {product.price}
                        </span>
                      )}
                    </div>
                  </div>
                </a>
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 mt-16">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-full border border-[#ddd] flex items-center justify-center disabled:opacity-30"
                aria-label="上一頁"
              >
                ‹
              </button>
              <span className="text-[13px] text-[#555]">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-8 h-8 rounded-full border border-[#ddd] flex items-center justify-center disabled:opacity-30"
                aria-label="下一頁"
              >
                ›
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
