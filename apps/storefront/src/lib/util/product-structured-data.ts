import { HttpTypes } from "@medusajs/types"
import { isVariantInStock } from "./inventory"
import { isVariantPreorder } from "./preorder"
import { productAttribute, productSearchText } from "./product-text"
import {
  getVariantColor,
  getVariantOptionValue,
  OPTION_KINDS,
} from "./variant-options"
import { STORE_NAME } from "./site"
import {
  buildReturnPolicy,
  buildShippingDetails,
  getRegionPolicies,
} from "./store-policies"

const SCHEMA_IN_STOCK = "https://schema.org/InStock"
const SCHEMA_OUT_OF_STOCK = "https://schema.org/OutOfStock"
const SCHEMA_BACK_ORDER = "https://schema.org/BackOrder"

export const getPricedVariants = (product: HttpTypes.StoreProduct) =>
  (product.variants ?? []).filter(
    (variant) => variant.calculated_price?.calculated_amount != null
  )

export const buildProductStructuredData = ({
  product,
  region,
  countryCode,
  productUrl,
}: {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
  countryCode: string
  productUrl: string
}) => {
  const currency = region.currency_code.toUpperCase()
  const images = (product.images ?? [])
    .map((image) => image.url)
    .filter(Boolean)
  if (!images.length && product.thumbnail) {
    images.push(product.thumbnail)
  }
  const description = productSearchText(product)
  const pattern = productAttribute(product, "pattern")
  const material = productAttribute(product, "material")
  const brand = { "@type": "Brand", name: STORE_NAME }
  const policies = getRegionPolicies(region)
  const optionTitles = new Map(
    (product.options ?? []).map((option) => [option.id, option.title])
  )

  const buildOffer = (variant: HttpTypes.StoreProductVariant, url: string) => ({
    "@type": "Offer",
    url,
    sku: variant.sku || undefined,
    price: variant.calculated_price!.calculated_amount!.toFixed(2),
    priceCurrency: currency,
    availability: !isVariantInStock(variant)
      ? SCHEMA_OUT_OF_STOCK
      : isVariantPreorder(variant)
        ? SCHEMA_BACK_ORDER
        : SCHEMA_IN_STOCK,
    itemCondition: "https://schema.org/NewCondition",
    ...(policies
      ? {
          shippingDetails: buildShippingDetails(policies, countryCode, currency),
          hasMerchantReturnPolicy: buildReturnPolicy(policies, countryCode),
        }
      : {}),
  })

  const variants = getPricedVariants(product)

  if (variants.length <= 1) {
    return {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.title,
      description,
      image: images,
      brand,
      color: variants[0] ? getVariantColor(product, variants[0]) : undefined,
      pattern,
      material,
      sku: variants[0]?.sku || undefined,
      url: productUrl,
      offers: variants[0] ? buildOffer(variants[0], productUrl) : undefined,
    }
  }

  return {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: product.title,
    description,
    image: images,
    brand,
    pattern,
    material,
    url: productUrl,
    productGroupID: product.id,
    variesBy: (product.options ?? []).map((option) =>
      OPTION_KINDS.size.test((option.title ?? "").trim())
        ? "https://schema.org/size"
        : OPTION_KINDS.color.test((option.title ?? "").trim())
          ? "https://schema.org/color"
          : option.title
    ),
    hasVariant: variants.map((variant) => {
      const variantUrl = `${productUrl}?v_id=${variant.id}`
      return {
        "@type": "Product",
        name: `${product.title} - ${variant.title}`,
        description,
        size: getVariantOptionValue(product, variant, OPTION_KINDS.size),
        color: getVariantColor(product, variant),
        sku: variant.sku || undefined,
        image: variant.images?.[0]?.url || images[0],
        additionalProperty: (variant.options ?? []).map((value) => ({
          "@type": "PropertyValue",
          name: optionTitles.get(value.option_id ?? ""),
          value: value.value,
        })),
        offers: buildOffer(variant, variantUrl),
      }
    }),
  }
}

/** Serializes JSON-LD for a `<script>` tag without allowing `</script>` breakouts. */
export const toJsonLd = (data: unknown) =>
  JSON.stringify(data).replace(/</g, "\\u003c")
