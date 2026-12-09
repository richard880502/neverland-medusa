"use server"

import { sdk } from "@lib/config"
import { ECPAY_PROVIDER_ID } from "@lib/constants"
import { HttpTypes } from "@medusajs/types"
import { getAuthHeaders } from "./cookies"
import {
  activePaymentSession,
  codEligible,
  cvsBlockingMessage,
  cvsStatusOf,
  type CartCvsStatus,
} from "@lib/util/ecpay-cvs"
import { initiatePaymentSession } from "./cart"
import { listCartShippingOptionsWithMetadata } from "./ecpay-logistics"

export type EcpayPaymentMethodView = {
  value: "Credit" | "ATM" | "CVS" | "BARCODE"
  label: string
  description: string
  is_async: boolean
  expire_days: number | null
}

export type EcpayPaymentInfo = {
  method?: string
  bank_code?: string
  v_account?: string
  payment_no?: string
  barcode_1?: string
  barcode_2?: string
  barcode_3?: string
  expire_date?: string
}

export type EcpayOrderSummary = {
  order_id: string
  order_code: string
  status: string
  email: string | null
  currency_code: string
  items: {
    product_title: string | null
    variant_title: string | null
    quantity: number
    unit_price: number
  }[]
  total: number
  created_at: string
  payment_status: string
  payment_method: string | null
  is_async: boolean
  payment_info: EcpayPaymentInfo | null
}

export type EcpayOrderLookup =
  | { status: "found"; order: EcpayOrderSummary }
  | { status: "pending"; reason: string }
  | { status: "failed"; reason: string }
  | { status: "error"; reason: string }

const MERCHANT_TRADE_NO = /^[A-Za-z0-9]{1,20}$/

/** The ECPay methods the backend has enabled (GET /store/ecpay/payment-methods). */
export async function listEcpayPaymentMethods(): Promise<
  EcpayPaymentMethodView[]
> {
  return sdk.client
    .fetch<{ payment_methods: EcpayPaymentMethodView[] }>(
      `/store/ecpay/payment-methods`,
      { method: "GET", cache: "no-store" }
    )
    .then(({ payment_methods }) => payment_methods)
    .catch(() => [])
}

/** Looks an order up by ECPay's MerchantTradeNo. Never throws. */
export async function lookupEcpayOrder(
  merchantTradeNo: string
): Promise<EcpayOrderLookup> {
  if (!MERCHANT_TRADE_NO.test(merchantTradeNo)) {
    return { status: "error", reason: "無效的交易編號。" }
  }

  return sdk.client
    .fetch<
      | { status: "found"; order: EcpayOrderSummary }
      | { status: "pending" | "failed"; reason: string }
    >(`/store/ecpay/order-by-merchant-trade-no`, {
      method: "GET",
      query: { merchant_trade_no: merchantTradeNo },
      cache: "no-store",
    })
    .catch(
      (): EcpayOrderLookup => ({
        status: "error",
        reason: "暫時無法查詢訂單，請稍後再試。",
      })
    )
}

/**
 * Where the cart stands on ECPay CVS pickup, read fresh from the backend:
 * the selected shipping option's CVS sub-type (shipping option metadata
 * `ecpay_logistics_sub_type`, null for home delivery) and whether a store of
 * that same chain is in `cart.metadata.ecpay_cvs`.
 *
 * Shipping options must be fetched with `+metadata`: the plain
 * /store/shipping-options list does not return metadata.
 */
export async function getCartCvsStatus(
  cartId: string
): Promise<CartCvsStatus | null> {
  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: {
        fields:
          "id,total,metadata,shipping_address.address_1,shipping_methods.shipping_option_id",
      },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => null)

  if (!cart) {
    return null
  }

  const optionId = cart.shipping_methods?.at(-1)?.shipping_option_id
  const options = optionId
    ? await listCartShippingOptionsWithMetadata(cartId)
    : []

  if (options === null) {
    return null
  }

  return cvsStatusOf(cart, options.find((option) => option.id === optionId))
}

/** True when cash on delivery may be offered for the cart (production rule). */
export async function isCartCodEligible(cartId: string): Promise<boolean> {
  const status = await getCartCvsStatus(cartId)
  return !!status && codEligible(status)
}

export type EcpayRedirectFormResult =
  | { ok: true; actionUrl: string; params: Record<string, string> }
  | { ok: false; error: string }

/**
 * Returns the form the browser has to POST to ECPay (action URL + signed
 * params). Errors are returned, not thrown, so the message survives Next.js'
 * production error redaction.
 *
 * Like the WordPress checkout, every submit starts a fresh ECPay session (a
 * new MerchantTradeNo): ECPay refuses a MerchantTradeNo it has already seen,
 * which happens whenever the customer comes back from the ECPay page without
 * paying and presses the button again. Creating a session also deletes the
 * cart's other sessions, so nothing stale can be authorized.
 */
export async function getEcpayRedirectForm(
  cartId: string
): Promise<EcpayRedirectFormResult> {
  const cvs = await getCartCvsStatus(cartId)

  if (!cvs) {
    return { ok: false, error: "暫時無法讀取購物車，請重新整理後再試。" }
  }
  const blocking = cvsBlockingMessage(cvs)
  if (blocking) {
    return { ok: false, error: blocking }
  }

  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: {
        fields: "id,payment_collection.id,payment_collection.payment_sessions.*",
      },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => null)

  if (!cart) {
    return { ok: false, error: "暫時無法讀取購物車，請重新整理後再試。" }
  }

  const current = activePaymentSession(cart)

  if (!current || current.provider_id !== ECPAY_PROVIDER_ID) {
    return { ok: false, error: "請重新選擇付款方式。" }
  }

  // Keep the chosen ChoosePayment and this storefront's return URLs.
  const previous = (current.data ?? {}) as Record<string, unknown>
  const sessionData: Record<string, unknown> = {}
  for (const key of ["payment_method", "order_result_url", "client_back_url"]) {
    if (typeof previous[key] === "string") {
      sessionData[key] = previous[key]
    }
  }

  let fresh: HttpTypes.StorePaymentSession | undefined
  try {
    const { payment_collection } = await initiatePaymentSession(cart, {
      provider_id: ECPAY_PROVIDER_ID,
      data: sessionData,
    })
    fresh = activePaymentSession({ payment_collection })
  } catch {
    fresh = undefined
  }

  const data = (fresh?.data ?? {}) as {
    action_url?: string
    params?: Record<string, string>
  }

  if (
    fresh?.provider_id !== ECPAY_PROVIDER_ID ||
    !data.action_url ||
    !data.params?.CheckMacValue
  ) {
    return {
      ok: false,
      error: "無法建立綠界付款資料，請稍後再試或聯繫客服。",
    }
  }

  return { ok: true, actionUrl: data.action_url, params: data.params }
}
