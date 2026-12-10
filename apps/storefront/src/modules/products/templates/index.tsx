import React, { Suspense } from "react"

import VariantImageGallery from "@modules/products/components/image-gallery/variant-image-gallery"
import ProductActions from "@modules/products/components/product-actions"
import ProductTabs from "@modules/products/components/product-tabs"
import RelatedProducts from "@modules/products/components/related-products"
import ProductInfo, {
  ProductIntro,
  ProductMeta,
} from "@modules/products/templates/product-info"
import SkeletonRelatedProducts from "@modules/skeletons/templates/skeleton-related-products"
import { notFound } from "next/navigation"
import { HttpTypes } from "@medusajs/types"
import { sanitizeHtml } from "@lib/util/sanitize-html"
import { autop } from "@lib/util/autop"

type ProductTemplateProps = {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
  countryCode: string
}

/** 移除 <img> 與空段落，取得產品內文 HTML */
const buildIntroHtml = (raw: unknown): string | null => {
  if (typeof raw !== "string" || !raw.trim()) {
    return null
  }

  const withoutImages = sanitizeHtml(autop(raw)).replace(/<img\b[^>]*>/gi, "")
  const withoutEmptyParagraphs = withoutImages
    .replace(/<p[^>]*>(?:\s|&nbsp;|\u00a0)*<\/p>/gi, "")
    .trim()

  return withoutEmptyParagraphs || null
}

const ProductTemplate: React.FC<ProductTemplateProps> = ({
  product,
  region,
  countryCode,
}) => {
  if (!product || !product.id) {
    return notFound()
  }

  const introHtml = buildIntroHtml(product.metadata?.description_html)

  return (
    <div className="content-container mx-auto max-w-[1040px] px-5 small:px-0 pt-[50px]">
      <div
        className="flex flex-col small:flex-row small:items-start small:justify-between gap-y-6 small:gap-y-0"
        data-testid="product-container"
      >
        <div className="w-full small:w-[468px]">
          <VariantImageGallery product={product} />
        </div>
        <div className="w-full small:w-[416px] flex flex-col">
          <ProductInfo product={product} />
          <ProductActions product={product} region={region} />
          <ProductMeta product={product} />
          <ProductIntro
            html={introHtml}
            fallbackText={product.description}
          />
        </div>
      </div>
      <div className="mt-[60px]">
        <ProductTabs
          product={product}
          descriptionHtml={sanitizeHtml(
            typeof product.metadata?.description_html === "string"
              ? autop(product.metadata.description_html)
              : null
          )}
        />
      </div>
      <div
        className="mt-[60px]"
        data-testid="related-products-container"
      >
        <Suspense fallback={<SkeletonRelatedProducts />}>
          <RelatedProducts product={product} countryCode={countryCode} />
        </Suspense>
      </div>
    </div>
  )
}

export default ProductTemplate
