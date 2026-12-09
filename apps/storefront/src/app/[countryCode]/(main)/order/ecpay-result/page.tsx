import { lookupEcpayOrder } from "@lib/data/ecpay"
import { Heading, Text } from "@modules/common/components/ui"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "付款結果",
}

type Props = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ mtn?: string }>
}

/**
 * Where the browser lands after ECPay when the order can't be shown yet.
 * ECPay's server callback is the authority for the payment status; this page
 * only explains it and lets the customer retry.
 */
export default async function EcpayResultPage(props: Props) {
  const { mtn } = await props.searchParams

  const lookup = mtn ? await lookupEcpayOrder(mtn) : null

  // Go through the route handler (it can clear the completed cart's cookie,
  // a server component can't), which then redirects to the confirmed page.
  const resultRoute = mtn
    ? `/api/ecpay/order-result?MerchantTradeNo=${encodeURIComponent(mtn)}`
    : null

  if (lookup?.status === "found" && resultRoute) {
    redirect(resultRoute)
  }

  const failed = lookup?.status === "failed"
  const pending = lookup?.status === "pending"

  let message = "找不到對應的付款紀錄，請稍後重新整理，或聯絡我們。"
  if (lookup?.status === "failed" || lookup?.status === "error") {
    message = lookup.reason
  } else if (pending) {
    message =
      "付款已受理，訂單建立中，請稍後重新整理。若已完成付款，訂單確認信會寄到您的信箱。"
  }

  return (
    <div className="content-container py-12 max-w-2xl" data-testid="ecpay-result">
      <Heading level="h1" className="text-3xl text-ink mb-4">
        {failed ? "付款失敗" : pending ? "付款處理中" : "找不到這筆訂單"}
      </Heading>
      <Text className="mb-6" role={failed ? "alert" : "status"}>
        {message}
      </Text>
      <div className="flex gap-x-6">
        {!failed && resultRoute && (
          <a href={resultRoute} className="underline">
            重新整理
          </a>
        )}
        <LocalizedClientLink href="/checkout?step=payment" className="underline">
          {failed ? "重新結帳" : "回到結帳頁"}
        </LocalizedClientLink>
        <LocalizedClientLink href="/contact" className="underline">
          聯絡我們
        </LocalizedClientLink>
      </div>
    </div>
  )
}
