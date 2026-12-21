"use client"

import { usePlasmicQueryData } from "@plasmicapp/query"
import { fetchCategoryProducts } from "@lib/plasmic/medusa-fetch"
import { PRODUCT_CARD_IMAGE_SIZES } from "@lib/util/image-variants"
import ResponsiveImage from "@modules/common/components/responsive-image"

export type MedusaProductGridProps = {
  categoryHandle: string
  limit: number
}

export default function MedusaProductGrid({
  categoryHandle,
  limit,
}: MedusaProductGridProps) {
  const { data, error } = usePlasmicQueryData<Awaited<
    ReturnType<typeof fetchCategoryProducts>
  >>(`medusa-product-grid-${categoryHandle}-${limit}`, () =>
    fetchCategoryProducts(categoryHandle, limit)
  )

  if (error) {
    return <div style={{ padding: 16, color: "#b91c1c" }}>載入商品失敗：{error.message}</div>
  }

  if (!data) {
    return <div style={{ padding: 16, color: "#6b7280" }}>載入商品中…</div>
  }

  if (data.length === 0) {
    return (
      <div style={{ padding: 16, color: "#6b7280" }}>
        分類「{categoryHandle || "(未設定)"}」沒有找到商品
      </div>
    )
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
        gap: 24,
      }}
    >
      {data.map((product) => (
        <a
          key={product.id}
          href={`/tw/products/${product.handle}`}
          style={{ display: "block", textDecoration: "none", color: "inherit" }}
        >
          {product.thumbnail && (
            <ResponsiveImage
              src={product.thumbnail}
              alt={product.title}
              sizes={PRODUCT_CARD_IMAGE_SIZES}
              style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "cover" }}
            />
          )}
          <div style={{ marginTop: 8, fontSize: 14 }}>{product.title}</div>
          <div style={{ fontWeight: 700 }}>
            {product.price}
            {product.originalPrice && (
              <span
                style={{
                  marginLeft: 8,
                  textDecoration: "line-through",
                  color: "#9ca3af",
                  fontWeight: 400,
                }}
              >
                {product.originalPrice}
              </span>
            )}
          </div>
        </a>
      ))}
    </div>
  )
}
