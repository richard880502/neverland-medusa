"use server"

import { sdk } from "@lib/config"
import { ECPAY_PROVIDER_ID } from "@lib/constants"
import { HttpTypes } from "@medusajs/types"
import { getAuthHeaders } from "./cookies"
import { listCartShippingMethods } from "./fulfillment"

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
 * True when the cart's selected shipping method is an ECPay CVS pickup option
 * (shipping option metadata `ecpay_logistics_sub_type`). Cash on delivery is
 * only offered in that case, same rule as production.
 */
export async function isCartCvsShipping(cartId: string): Promise<boolean> {
  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: { fields: "shipping_methods.shipping_option_id" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => null)

  const optionIds = (cart?.shipping_methods ?? [])
    .map((m) => m.shipping_option_id)
    .filter((id): id is string => !!id)

  if (!optionIds.length) {
    return false
  }

  const options = (await listCartShippingMethods(cartId)) ?? []

  return options.some(
    (option) =>
      optionIds.includes(option.id) &&
      !!(
        (option as unknown as { metadata?: Record<string, unknown> | null })
          .metadata?.ecpay_logistics_sub_type
      )
  )
}

/**
 * Reads the ECPay payment session of the cart and returns the form the
 * browser has to POST to ECPay (action URL + signed params).
 */
export async function getEcpayRedirectForm(
  cartId: string
): Promise<{ actionUrl: string; params: Record<string, string> }> {
  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: { fields: "payment_collection.payment_sessions.*" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)

  // If the customer switched method, an older session may linger; the newest
  // one is last.
  const session = cart.payment_collection?.payment_sessions
    ?.filter((s) => s.provider_id === ECPAY_PROVIDER_ID)
    .at(-1)
  const data = (session?.data ?? {}) as {
    action_url?: string
    params?: Record<string, string>
  }

  if (!data.action_url || !data.params?.CheckMacValue) {
    throw new Error("無法建立綠界付款資料，請稍後再試或聯繫客服。")
  }

  return { actionUrl: data.action_url, params: data.params }
}
