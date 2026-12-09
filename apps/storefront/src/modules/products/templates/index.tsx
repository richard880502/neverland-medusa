import React, { Suspense } from "react"

import VariantImageGallery from "@modules/products/components/image-gallery/variant-image-gallery"
import ProductActions from "@modules/products/components/product-actions"
import ProductOnboardingCta from "@modules/products/components/product-onboarding-cta"
import ProductTabs from "@modules/products/components/product-tabs"
import RelatedProducts from "@modules/products/components/related-products"
import ProductInfo from "@modules/products/templates/product-info"
import SkeletonRelatedProducts from "@modules/skeletons/templates/skeleton-related-products"
import { notFound } from "next/navigation"
import { HttpTypes } from "@medusajs/types"
import { sanitizeHtml } from "@lib/util/sanitize-html"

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

  return (
    <>
      <div
        className="content-container flex flex-col small:flex-row small:items-start gap-x-10 py-6 relative"
        data-testid="product-container"
      >
        <div className="w-full small:w-[52%]">
          <VariantImageGallery product={product} />
        </div>
        <div className="w-full small:w-[44%] flex flex-col py-8 small:py-0 gap-y-6">
          <ProductInfo product={product} />
          <ProductOnboardingCta />
          <ProductActions product={product} region={region} />
        </div>
      </div>
      <div className="content-container">
        <ProductTabs
          product={product}
          descriptionHtml={sanitizeHtml(
            typeof product.metadata?.description_html === "string"
              ? product.metadata.description_html
              : null
          )}
        />
      </div>
      <div
        className="content-container my-16 small:my-[70px]"
        data-testid="related-products-container"
      >
        <Suspense fallback={<SkeletonRelatedProducts />}>
          <RelatedProducts product={product} countryCode={countryCode} />
        </Suspense>
      </div>
    </>
  )
}

export default ProductTemplate
