// 找出規格的尺寸、顏色選項值；Google 商品資料（feed）和商品頁結構化資料共用。
import type { HttpTypes } from "@medusajs/types"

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
