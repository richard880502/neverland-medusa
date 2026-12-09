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

/** 貨到付款只開放 7-11、全家（與後端 cod-payment/lib/constants.ts 一致） */
export const COD_ALLOWED_SUB_TYPES = ["UNIMARTC2C", "FAMIC2C"]
/** 綠界代收金額上限（與後端 COD_AMOUNT_MAX 一致） */
export const COD_AMOUNT_MAX = 20000

export type CartCvsStatus = {
  /** 已選運送方式的超商子類型；宅配或尚未選運送方式為 null */
  cvsSubType: string | null
  /** 已選好「同一種超商」的門市 */
  storeSelected: boolean
  /**
   * 運送方式是宅配，但收件資料是超商取貨模式（地址空白）——客人在收件資料
   * 改成超商取貨後還沒重選運送方式，直接用 ?step=payment 跳過來就會這樣。
   */
  homeAddressMissing: boolean
  total: number
}

export function cvsStatusOf(
  cart: Pick<HttpTypes.StoreCart, "metadata" | "total" | "shipping_address">,
  option?: { metadata?: Record<string, unknown> | null } | null
): CartCvsStatus {
  const cvsSubType = cvsSubTypeOf(option)
  const selection = cart.metadata?.ecpay_cvs as CvsSelection | undefined
  return {
    cvsSubType,
    storeSelected:
      !!cvsSubType &&
      !!selection?.store_id &&
      selection.logistics_sub_type === cvsSubType,
    homeAddressMissing:
      !!option &&
      !cvsSubType &&
      !(cart.shipping_address?.address_1 ?? "").trim(),
    total: Number(cart.total ?? 0),
  }
}

/** 運送資料不完整、不能前往付款時的提示；可以繼續則回 null */
export function cvsBlockingMessage(status: CartCvsStatus): string | null {
  if (status.cvsSubType && !status.storeSelected) {
    return "請先在「運送方式」選擇超商取貨的門市，再繼續付款。"
  }
  if (status.homeAddressMissing) {
    return "請重新選擇運送方式，或填寫宅配地址。"
  }
  return null
}

/** 後端 complete-cart validate hook 的同一套規則（後端才是權威） */
export function codEligible(status: CartCvsStatus): boolean {
  return (
    !!status.cvsSubType &&
    COD_ALLOWED_SUB_TYPES.includes(status.cvsSubType) &&
    status.total >= 1 &&
    status.total <= COD_AMOUNT_MAX
  )
}

/**
 * 購物車目前生效的付款 session。Medusa 建新 session 時會刪掉其他 session，
 * 所以正常只有一個；只認 pending（付款失敗等狀態的 session 不能再拿來付），
 * 結帳各元件與綠界轉址一律用這個函式，選到的才會是同一個。
 */
export function activePaymentSession(
  cart: Pick<HttpTypes.StoreCart, "payment_collection">
): HttpTypes.StorePaymentSession | undefined {
  return cart.payment_collection?.payment_sessions
    ?.filter((session) => session.status === "pending")
    .at(-1)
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
