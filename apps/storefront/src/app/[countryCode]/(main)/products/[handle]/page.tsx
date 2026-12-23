import { Metadata } from "next"
import { notFound } from "next/navigation"
import { listProducts } from "@lib/data/products"
import { getRegion, listRegions } from "@lib/data/regions"
import ProductTemplate from "@modules/products/templates"
import { HttpTypes } from "@medusajs/types"
import { isVariantInStock } from "@lib/util/inventory"
import { isPreorderOnly } from "@lib/util/preorder"
import {
  buildProductStructuredData,
  getPricedVariants,
  toJsonLd,
} from "@lib/util/product-structured-data"
import { productSearchText, productSearchTitle } from "@lib/util/product-text"
import { getSiteOrigin, listCountryCodes, STORE_NAME } from "@lib/util/site"
import { getPageUrl } from "@lib/util/canonical"
import TrackViewItem from "@modules/tracking/components/track-view-item"
import { productToTrackItem } from "@lib/tracking/items"
import { decodeParam } from "@lib/util/decode-param"
import { getPlasmicLayout } from "@lib/plasmic/get-plasmic-layout"
import PlasmicClientRoot from "../../../../../components/plasmic/PlasmicClientRoot"
import { ProductDataProvider } from "../../../../../components/plasmic/product/ProductContext"

type Props = {
  params: Promise<{ countryCode: string; handle: string }>
}

export const dynamic = "force-static"
export const revalidate = 60

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  const handle = decodeParam(params.handle)
  const region = await getRegion(params.countryCode)

  if (!region) {
    notFound()
  }

  const product = await listProducts({
    countryCode: params.countryCode,
    queryParams: { handle },
  }).then(({ response }) => response.products[0])

  if (!product) {
    notFound()
  }

  const [origin, regions] = await Promise.all([getSiteOrigin(), listRegions()])
  const path = `/products/${product.handle}`
  const productUrl = await getPageUrl(params.countryCode, path)
  // 搜尋結果大約只顯示前 160 個字
  const description = productSearchText(product, 160)

  return {
    title: `${productSearchTitle(product)} | ${STORE_NAME}`,
    description,
    alternates: {
      canonical: productUrl,
      languages: Object.fromEntries(
        listCountryCodes(regions).map((code) => [
          `en-${code.toUpperCase()}`,
          `${origin}/${code}${path}`,
        ])
      ),
      types: { "text/markdown": `${productUrl}.md` },
    },
    openGraph: {
      title: `${product.title} | ${STORE_NAME}`,
      description,
      url: productUrl,
      images: product.thumbnail ? [product.thumbnail] : [],
    },
  }
}

const ProductMetaTags = ({
  product,
  region,
}: {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
}) => {
  const variants = getPricedVariants(product)
  const cheapest = variants.reduce<HttpTypes.StoreProductVariant | undefined>(
    (min, v) =>
      !min ||
      v.calculated_price!.calculated_amount! <
        min.calculated_price!.calculated_amount!
        ? v
        : min,
    undefined
  )
  const currency = region.currency_code.toUpperCase()
  const amount = cheapest?.calculated_price?.calculated_amount?.toFixed(2)

  return (
    <>
      <meta property="og:type" content="product" />
      {amount && (
        <>
          <meta property="product:price:amount" content={amount} />
          <meta property="product:price:currency" content={currency} />
          <meta property="og:price:amount" content={amount} />
          <meta property="og:price:currency" content={currency} />
        </>
      )}
      <meta
        property="product:availability"
        content={
          !variants.some(isVariantInStock)
            ? "out of stock"
            : isPreorderOnly(variants)
              ? "available for order"
              : "in stock"
        }
      />
    </>
  )
}

export default async function ProductPage(props: Props) {
  const params = await props.params
  const region = await getRegion(params.countryCode)

  if (!region) {
    notFound()
  }

  const pricedProduct = await listProducts({
    countryCode: params.countryCode,
    queryParams: { handle: decodeParam(params.handle) },
  }).then(({ response }) => response.products[0])

  if (!pricedProduct) {
    notFound()
  }

  const origin = await getSiteOrigin()
  const productPageData = await getPlasmicLayout("ProductPage")
  const structuredData = buildProductStructuredData({
    product: pricedProduct,
    region,
    countryCode: params.countryCode,
    productUrl: `${origin}/${params.countryCode}/products/${pricedProduct.handle}`,
  })

  return (
    <>
      <ProductMetaTags product={pricedProduct} region={region} />
      <TrackViewItem item={productToTrackItem(pricedProduct)} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLd(structuredData) }}
      />
      {productPageData ? (
        // 版型在 Plasmic Studio 的「ProductPage」元件；積木從這裡拿商品資料
        <ProductDataProvider
          value={{
            product: pricedProduct,
            region,
            countryCode: params.countryCode,
          }}
        >
          <PlasmicClientRoot
            prefetchedData={productPageData}
            componentName="ProductPage"
          />
        </ProductDataProvider>
      ) : (
        // Studio 還沒有「ProductPage」或抓不到時，用程式裡的版面
        <ProductTemplate
          product={pricedProduct}
          region={region}
          countryCode={params.countryCode}
        />
      )}
    </>
  )
}
