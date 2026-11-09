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
    <div className="content-container py-8">
      {heading && (
        <h1 className="txt-xlarge text-ink mb-8">{heading}</h1>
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
          <ul className="grid grid-cols-2 small:grid-cols-3 gap-x-6 gap-y-10">
            {data.products.map((product) => (
              <li key={product.id}>
                <a
                  href={`/tw/products/${product.handle}`}
                  className="group block"
                >
                  {product.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.thumbnail}
                      alt={product.title}
                      className="w-full aspect-[29/34] object-cover bg-ui-bg-subtle transition-opacity duration-[250ms] group-hover:opacity-[0.84]"
                    />
                  )}
                  <div className="flex flex-col mt-3 gap-y-0.5">
                    <span className="text-ink">{product.title}</span>
                    <div className="flex items-center gap-x-2">
                      {product.originalPrice && (
                        <span className="text-ui-fg-muted line-through text-small-regular">
                          {product.originalPrice}
                        </span>
                      )}
                      {product.price && (
                        <span className="text-ink font-bold">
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
            <div className="flex items-center justify-center gap-4 mt-12">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-9 h-9 rounded-full border border-[#ddd] flex items-center justify-center disabled:opacity-30"
                aria-label="上一頁"
              >
                ‹
              </button>
              <span className="text-small-regular text-ui-fg-subtle">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-9 h-9 rounded-full border border-[#ddd] flex items-center justify-center disabled:opacity-30"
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
