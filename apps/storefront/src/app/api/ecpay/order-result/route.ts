import { removeCartId } from "@lib/data/cookies"
import { lookupEcpayOrder } from "@lib/data/ecpay"
import { NextRequest, NextResponse } from "next/server"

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

  if (lookup.status === "found") {
    // The order exists, so the cart cookie is no longer needed. It is kept in
    // every other case so a failed payment can be retried with the same cart.
    await removeCartId()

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

  return handle(req, merchantTradeNo)
}

export async function GET(req: NextRequest) {
  return handle(req, req.nextUrl.searchParams.get("MerchantTradeNo"))
}
