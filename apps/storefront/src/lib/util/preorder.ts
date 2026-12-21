// 規格開了「沒庫存也能下單」(allow_backorder) 就是預購，客人下單後店家才叫貨
// 規則見 docs/preorder.md；後端 apps/backend/src/lib/preorder.ts 的出貨文字要跟這裡一致

import type { HttpTypes } from "@medusajs/types"

// 叫貨到寄出的天數
export const PREORDER_LEAD_DAYS = { min: 14, max: 21 }

// 商品標籤
export const PREORDER_LABEL = "預購"

// 前台顯示的出貨文字
export const PREORDER_SHIP_TEXT = `下單後約 ${PREORDER_LEAD_DAYS.min / 7}–${PREORDER_LEAD_DAYS.max / 7} 週出貨`

// 判斷變體是否為預購
export const isVariantPreorder = (
  variant: Pick<HttpTypes.StoreProductVariant, "allow_backorder"> | null | undefined
): boolean => variant?.allow_backorder === true

/** 回傳最新出貨日，供 Google Merchant 的 availability_date 使用 */
export const preorderAvailabilityDate = (now: Date = new Date()): string => {
  const shipDate = new Date(
    now.getTime() + PREORDER_LEAD_DAYS.max * 24 * 60 * 60 * 1000
  )
  const date = shipDate.toLocaleDateString("sv-SE", {
    timeZone: "Asia/Taipei",
  })

  return `${date}T00:00+0800`
}
