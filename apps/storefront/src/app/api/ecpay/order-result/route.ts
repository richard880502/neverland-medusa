import { sdk } from "@lib/config"
import { getAuthHeaders, getCartId, removeCartId } from "@lib/data/cookies"
import { lookupEcpayOrder } from "@lib/data/ecpay"
import { HttpTypes } from "@medusajs/types"
import { NextRequest, NextResponse } from "next/server"

const clearCartCookieIfCompleted = async () => {
  const cartId = await getCartId()
  if (!cartId) {
    return
  }

  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: { fields: "id,completed_at" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => undefined)

  if (cart?.completed_at) {
    await removeCartId()
  }
}

/**
 * ECPay sends the customer's browser here after payment (OrderResultURL, a
 * POST for credit cards) or after taking a payment number (ClientRedirectURL
 * for ATM / CVS / barcode, a GET). This is UX only: ECPay's server-to-server
 * callback to the backend (/ecpay/callback) decides the payment status and
 * creates the order.
 */
const handle = async (req: NextRequest, merchantTradeNo: string | null) => {
  const origin = (
    process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin
  ).replace(/\/$/, "")
  const countryCode = process.env.NEXT_PUBLIC_DEFAULT_REGION || "tw"

  // 303 so the browser follows with a GET after ECPay's POST.
  const redirect = (path: string) =>
    NextResponse.redirect(`${origin}${path}`, 303)

  const tradeNo = (merchantTradeNo ?? "").trim()
  const resultPage = `/${countryCode}/order/ecpay-result?mtn=${encodeURIComponent(tradeNo)}`

  if (!tradeNo) {
    return redirect(`/${countryCode}/order/ecpay-result`)
  }

  const lookup = await lookupEcpayOrder(tradeNo)

  // Drop the cart cookie once *its own* cart has become an order. Keyed on the
  // cookie's cart rather than on the looked-up order, so a failed payment can
  // still be retried with the same cart and an unrelated MerchantTradeNo link
  // can't clear someone's cart.
  await clearCartCookieIfCompleted()

  if (lookup.status === "found") {
    return redirect(
      `/${countryCode}/order/${lookup.order.order_id}/confirmed?mtn=${encodeURIComponent(tradeNo)}`
    )
  }

  // pending / failed / error: the notice page looks the order up again.
  return redirect(resultPage)
}

export async function POST(req: NextRequest) {
  let merchantTradeNo: string | null = null

  try {
    const form = await req.formData()
    const value = form.get("MerchantTradeNo")
    merchantTradeNo = typeof value === "string" ? value : null
  } catch {
    merchantTradeNo = null
  }

  // ECPay's POST is a cross-site request, so the SameSite=Lax cart cookie is
  // not sent with it and could not be checked here. Bounce to the GET handler
  // (a top-level GET navigation, which does carry Lax cookies).
  const tradeNo = (merchantTradeNo ?? "").trim()
  if (/^[A-Za-z0-9]{1,20}$/.test(tradeNo)) {
    const origin = (
      process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin
    ).replace(/\/$/, "")
    return NextResponse.redirect(
      `${origin}/api/ecpay/order-result?MerchantTradeNo=${encodeURIComponent(tradeNo)}`,
      303
    )
  }

  return handle(req, merchantTradeNo)
}

export async function GET(req: NextRequest) {
  return handle(req, req.nextUrl.searchParams.get("MerchantTradeNo"))
}
