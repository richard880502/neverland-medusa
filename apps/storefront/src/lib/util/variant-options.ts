// 找出規格的尺寸、顏色選項值；Google 商品資料（feed）和商品頁結構化資料共用。
import type { HttpTypes } from "@medusajs/types"
import { productAttribute } from "./product-text"

export const OPTION_KINDS = {
  size: /^(size|尺寸|尺碼|尺码)$/i,
  color: /^(colou?r|顏色|颜色|色彩)$/i,
}

/** 找出規格中某一種選項（尺寸、顏色）的值，沒有就回傳 undefined */
export function getVariantOptionValue(
  product: HttpTypes.StoreProduct,
  variant: HttpTypes.StoreProductVariant,
  kind: RegExp
): string | undefined {
  for (const o of variant.options ?? []) {
    const title =
      o.option?.title ??
      product.options?.find((p) => p.id === o.option_id)?.title
    if (!title || !kind.test(title.trim())) continue
    return o.value || undefined
  }
  return undefined
}

/**
 * 規格的顏色：先看規格自己的顏色選項，沒有才用說明裡寫的。
 * 商品有「款式」這類選項時，說明列的是所有款式的顏色，對不到是哪一個規格，所以不送。
 */
export function getVariantColor(
  product: HttpTypes.StoreProduct,
  variant: HttpTypes.StoreProductVariant
): string | undefined {
  const own = getVariantOptionValue(product, variant, OPTION_KINDS.color)
  if (own) return own
  const hasOtherChoices = (product.options ?? []).some(
    (option) =>
      !OPTION_KINDS.size.test((option.title ?? "").trim()) &&
      (option.values?.length ?? 0) > 1
  )
  return hasOtherChoices ? undefined : productAttribute(product, "color")
}
