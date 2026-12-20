/**
 * 這是判斷每個結帳步驟是否完成的唯一位置。
 * 不可只檢查欄位是否有值：會員購物車一開始已有帳戶 email，以及只有國家的地址；
 * 本店僅販售台灣，Medusa 會自動填入國家欄位。
 * 各規則文件：docs/checkout-steps.md。
 */
import { HttpTypes } from "@medusajs/types"

/** 結帳尚缺的項目，依送出訂單前的順序排列。 */
export type CheckoutGap = "recipient" | "delivery"

/** 各缺漏對應的 ?step=，開啟該步驟即可補齊。 */
export const CHECKOUT_GAP_STEP: Record<CheckoutGap, "address" | "delivery"> = {
  recipient: "address",
  delivery: "delivery",
}

/**
 * 收件資料是否已儲存。
 * 姓名、手機、Email 與帳單地址只有在顧客儲存「收件資料」表單時，
 * 才由 setTaiwanAddresses 一起寫入。
 */
export function recipientSaved(cart?: HttpTypes.StoreCart | null): boolean {
  return Boolean(
    cart?.shipping_address?.first_name?.trim() &&
      cart?.shipping_address?.phone?.trim() &&
      cart?.email &&
      cart?.billing_address
  )
}

/** 是否已選擇至少一種運送方式。 */
export function deliveryChosen(cart?: HttpTypes.StoreCart | null): boolean {
  return Boolean(cart?.shipping_methods?.length)
}

/** 第一個尚未完成的結帳項目。 */
export function firstCheckoutGap(
  cart?: HttpTypes.StoreCart | null
): CheckoutGap | null {
  if (!recipientSaved(cart)) {
    return "recipient"
  }
  if (!deliveryChosen(cart)) {
    return "delivery"
  }
  return null
}

/** 購物車頁「前往結帳」應開啟的步驟。 */
export function checkoutStepFor(
  cart?: HttpTypes.StoreCart | null
): "address" | "delivery" | "payment" {
  const gap = firstCheckoutGap(cart)
  return gap ? CHECKOUT_GAP_STEP[gap] : "payment"
}
