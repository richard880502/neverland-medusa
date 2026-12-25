import React from "react"

import { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { convertToLocale } from "@lib/util/money"
import { buildShortDescriptionHtml } from "@lib/util/product-html"
import { productToTrackItem } from "@lib/tracking/items"
import WishlistButton from "@modules/wishlist/components/wishlist-button"

type ProductInfoProps = {
  product: HttpTypes.StoreProduct
}

/** Plasmic 積木可調的外觀；不給就用正式站的預設值 */
export type ProductInfoStyleProps = {
  titleSize?: number
  titleColor?: string
  priceSize?: number
  priceColor?: string
  showShortDescription?: boolean
}

type VariantWithPrice = HttpTypes.StoreProductVariant & {
  calculated_price?: {
    calculated_amount: number
    original_amount?: number | null
    currency_code: string
    calculated_price?: { price_list_type?: string | null } | null
  }
}

type ProductIntroProps = {
  html?: string | null
  fallbackText?: string | null
}

/** 取變體價格的最小值與最大值，忽略缺少价格的變體 */
const getPriceRange = (product: HttpTypes.StoreProduct) => {
  const prices = ((product.variants ?? []) as VariantWithPrice[])
    .filter((v) => typeof v.calculated_price?.calculated_amount === "number")
    .map((v) => ({
      amount: v.calculated_price!.calculated_amount,
      currency_code: v.calculated_price!.currency_code,
      // 特價價目表的原價；不是特價就是 null
      original:
        v.calculated_price!.calculated_price?.price_list_type === "sale" &&
        typeof v.calculated_price!.original_amount === "number" &&
        v.calculated_price!.original_amount > v.calculated_price!.calculated_amount
          ? v.calculated_price!.original_amount
          : null,
    }))

  if (!prices.length) {
    return null
  }

  const min = prices.reduce((acc, cur) => (cur.amount < acc.amount ? cur : acc))
  const max = prices.reduce((acc, cur) => (cur.amount > acc.amount ? cur : acc))

  return { min, max }
}

const ProductInfo = ({
  product,
  titleSize,
  titleColor,
  priceSize,
  priceColor,
  showShortDescription = true,
}: ProductInfoProps & ProductInfoStyleProps) => {
  const range = getPriceRange(product)
  const shortDescription = buildShortDescriptionHtml(
    product.metadata?.short_description_html
  )

  return (
    <div id="product-info">
      <div className="mb-4 flex items-start justify-between gap-x-3">
        <h1
          className="m-0 font-[Arial,sans-serif] text-[20px] font-semibold leading-[1.4] text-[#333333]"
          style={{ fontSize: titleSize, color: titleColor }}
          data-testid="product-title"
        >
          {product.title}
        </h1>
        <WishlistButton
          productId={product.id}
          variant="page"
          trackItem={productToTrackItem(product)}
          className="shrink-0"
        />
      </div>

      {range && (
        <div
          className="mb-4 font-[Arial,sans-serif] text-[18px] text-[#242424]"
          style={{ fontSize: priceSize, color: priceColor }}
          data-testid="product-price-range"
        >
          {range.min.amount === range.max.amount ? (
            <>
              {/* 單一價格且在特價：照正式站先列劃線原價 */}
              {range.min.original !== null && (
                <del
                  className="mr-[6px] text-[#555555] opacity-50"
                  data-testid="product-original-price"
                >
                  {convertToLocale({
                    amount: range.min.original,
                    currency_code: range.min.currency_code,
                  })}
                </del>
              )}
              <span
                style={
                  range.min.original !== null ? { color: "#513d25" } : undefined
                }
              >
                {convertToLocale({
                  amount: range.min.amount,
                  currency_code: range.min.currency_code,
                })}
              </span>
            </>
          ) : (
            `${convertToLocale({
                amount: range.min.amount,
                currency_code: range.min.currency_code,
              })} – ${convertToLocale({
                amount: range.max.amount,
                currency_code: range.max.currency_code,
              })}`
          )}
        </div>
      )}

      {showShortDescription && !!shortDescription && (
        <div
          className="pb-5 border-b border-[#e6e6e6] whitespace-normal text-[14px] leading-[1.8] text-[#202020]"
          dangerouslySetInnerHTML={{ __html: shortDescription }}
        />
      )}
    </div>
  )
}

export const ProductMeta = ({ product }: ProductInfoProps) => {
  const variants = (product.variants ?? []) as VariantWithPrice[]
  const sku = variants[0]?.sku ?? ""
  const skuText = sku && !sku.startsWith("WC-") ? sku : "不提供"
  const categories = product.categories ?? []

  return (
    <div className="mt-6 pt-4 border-t border-[#e6e6e6] text-[13px] text-[#333]">
      <div>
        <strong>貨號:</strong> {skuText}
      </div>
      <div>
        <strong>分類:</strong>{" "}
        {categories.map((category, index) => (
          <React.Fragment key={category.id}>
            {index > 0 && ", "}
            <LocalizedClientLink
              href={`/categories/${category.handle}`}
              className="text-[#999999] hover:text-[#333]"
            >
              {category.name}
            </LocalizedClientLink>
          </React.Fragment>
        ))}
      </div>
    </div>
  )
}

// whitespace-normal：Plasmic 外層是 white-space: pre-wrap，會繼承進來，把標籤之間的
// 換行也畫成一整行空白。段落間距只由下面的 margin 決定。
const introClass =
  "mt-7 pt-[22px] border-t border-[#e6e6e6] whitespace-normal text-left text-[#333] text-[14px] leading-[1.8] " +
  "[&_*]:!text-left [&_p]:m-0 [&_p]:mb-[14px] [&_table]:mb-[14px] [&_hr]:my-[14px] [&_strong]:font-bold " +
  "[&_h2]:m-0 [&_h2]:mb-3 [&_h2]:font-[Arial,sans-serif] [&_h2]:text-[15px] [&_h2]:font-semibold [&_h2]:leading-[1.5] " +
  "[&_h3]:m-0 [&_h3]:mb-3 [&_h3]:font-[Arial,sans-serif] [&_h3]:text-[15px] [&_h3]:font-semibold [&_h3]:leading-[1.5] " +
  "[&_h4]:m-0 [&_h4]:mb-3 [&_h4]:font-[Arial,sans-serif] [&_h4]:text-[15px] [&_h4]:font-semibold [&_h4]:leading-[1.5]"

export const ProductIntro = ({ html, fallbackText }: ProductIntroProps) => {
  const hasHtml = !!html && !!html.trim()
  const hasFallback = !!fallbackText && !!fallbackText.trim()

  if (!hasHtml && !hasFallback) {
    return null
  }

  if (hasHtml) {
    return (
      <div
        data-testid="product-description"
        className={introClass}
        dangerouslySetInnerHTML={{ __html: html as string }}
      />
    )
  }

  return (
    <div data-testid="product-description" className={introClass}>
      <span className="whitespace-pre-line">{fallbackText}</span>
    </div>
  )
}

export default ProductInfo
