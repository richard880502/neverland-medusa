"use client"

import { usePlasmicQueryData } from "@plasmicapp/query"
import { fetchRelatedProducts } from "@lib/plasmic/medusa-fetch"
import { CardStyleProps, ProductCard, ProductGrid } from "../shared"
import { useProductData } from "./ProductContext"

export type RelatedProductsBlockProps = CardStyleProps & {
  className?: string
  heading?: string
  headingSize?: number
  limit?: number
  columns?: number
  gap?: number
}

export default function RelatedProductsBlock({
  className,
  heading = "相關商品",
  headingSize = 19,
  limit = 4,
  columns = 4,
  gap = 30,
  ...cardProps
}: RelatedProductsBlockProps) {
  const { product } = useProductData()

  const { data, isLoading } = usePlasmicQueryData(
    `related-${product?.id ?? ""}-${limit}`,
    async () => {
      if (!product) {
        return []
      }
      return fetchRelatedProducts(
        product.id,
        (product.categories ?? []).map((c) => c.id),
        limit
      )
    }
  )

  // 無商品、載入中、錯誤或無相關商品都不渲染
  if (!product || isLoading || !data || data.length === 0) {
    return null
  }

  return (
    <div className={className}>
      <h2
        style={{
          fontFamily: "Arial, sans-serif",
          fontWeight: 700,
          color: "#333333",
          fontSize: headingSize,
          marginBottom: 24,
        }}
      >
        {heading}
      </h2>
      <ProductGrid columns={columns} gap={gap}>
        {data.map((p) => (
          <ProductCard key={p.id} product={p} {...cardProps} />
        ))}
      </ProductGrid>
    </div>
  )
}
