import { HttpTypes } from "@medusajs/types"

/**
 * 超商取貨（綠界 C2C）相關的共用判斷。
 *
 * 資料契約（與後端 ecpay-logistics 一致）：
 *  - 運送選項 `metadata.ecpay_logistics_sub_type`（UNIMARTC2C / FAMIC2C ...）標示超商取貨選項
 *  - 選店結果存在 `cart.metadata.ecpay_cvs`，由後端 /ecpay/logistics/map-result 寫入，
 *    建立物流單時（api/ecpay/callback）由 order.metadata.ecpay_cvs 讀取
 */

export type CvsSelection = {
  logistics_sub_type: string
  store_id: string
  store_name?: string
  address?: string
  telephone?: string
}

export function cvsSubTypeOf(
  option?: { metadata?: Record<string, unknown> | null } | null
): string | null {
  const v = option?.metadata?.ecpay_logistics_sub_type
  return typeof v === "string" && v ? v : null
}

export function cartCvsSelection(
  cart: HttpTypes.StoreCart
): CvsSelection | null {
  const v = cart.metadata?.ecpay_cvs as CvsSelection | undefined
  return v && v.store_id ? v : null
}

/** 選到的是超商取貨選項時，必須已選好「同一種超商」的門市才能繼續 */
export function cvsStoreMatches(
  cart: HttpTypes.StoreCart,
  subType: string | null
): boolean {
  if (!subType) return true
  return cartCvsSelection(cart)?.logistics_sub_type === subType
}

export function buildCvsMapUrl(params: {
  cartId: string
  subType: string
  returnUrl: string
}): string {
  const base =
    process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
  const q = new URLSearchParams({
    cart_id: params.cartId,
    sub_type: params.subType,
    return_url: params.returnUrl,
  })
  return `${base}/ecpay/logistics/map?${q.toString()}`
}
