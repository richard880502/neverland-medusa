import React, { Suspense } from "react"

import VariantImageGallery from "@modules/products/components/image-gallery/variant-image-gallery"
import SaleBadge from "@modules/products/components/sale-badge"
import { getSalePercent } from "@lib/util/sale-percent"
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
import { buildDescriptionHtml, buildIntroHtml } from "@lib/util/product-html"

type ProductTemplateProps = {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
  countryCode: string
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
        <div className="relative w-full small:w-[468px]">
          <SaleBadge percent={getSalePercent(product)} />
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
          descriptionHtml={buildDescriptionHtml(product.metadata?.description_html)}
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
