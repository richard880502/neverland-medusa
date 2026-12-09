/**
 * 前台在建立 payment session 時可以帶自己的回跳網址（`data.order_result_url`、
 * `data.client_back_url`），讓 WordPress 與 Next.js 兩個前台共用同一個後端時，
 * 客人付完款都回到「發起結帳的那個前台」。
 *
 * 為了避免開放式轉址，網址一律經過 safeStorefrontReturnUrl()（來源要在
 * STOREFRONT_RETURN_ORIGINS / STORE_CORS 白名單內）；不合格就退回後台設定值。
 */

import { safeStorefrontReturnUrl } from "../../../lib/storefront-return-url"

export interface ResolvedReturnUrls {
  orderResultUrl: string | undefined
  clientBackUrl: string | undefined
  /** 通過白名單、需要存回 session data 的值（updatePayment 重算時才不會遺失） */
  accepted: { order_result_url?: string; client_back_url?: string }
}

export function resolveReturnUrls(
  data: Record<string, unknown> | undefined | null,
  fallback: { orderResultUrl?: string; clientBackUrl?: string }
): ResolvedReturnUrls {
  const orderResult = safeStorefrontReturnUrl(data?.order_result_url)
  const clientBack = safeStorefrontReturnUrl(data?.client_back_url)

  const accepted: ResolvedReturnUrls["accepted"] = {}
  if (orderResult) {
    accepted.order_result_url = orderResult
  }
  if (clientBack) {
    accepted.client_back_url = clientBack
  }

  return {
    orderResultUrl: orderResult ?? fallback.orderResultUrl,
    clientBackUrl: clientBack ?? fallback.clientBackUrl,
    accepted,
  }
}
