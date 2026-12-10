import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import PaymentWrapper from "@modules/checkout/components/payment-wrapper"
import CheckoutForm from "@modules/checkout/templates/checkout-form"
import CheckoutSummary from "@modules/checkout/templates/checkout-summary"
import TrackBeginCheckout from "@modules/tracking/components/track-begin-checkout"
import { lineItemToTrackItem } from "@lib/tracking/items"
import { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "結帳 - Neverland",
}

export default async function Checkout(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const cart = await retrieveCart()

  // 照 WooCommerce：沒有購物車或購物車是空的，結帳頁導回購物車（舊網址 /checkout/ 也會走到這裡）
  if (!cart || !cart.items?.length) {
    redirect(`/${countryCode}/cart`)
  }

  const customer = await retrieveCustomer()

  return (
    <div className="grid grid-cols-1 small:grid-cols-[1fr_416px] content-container gap-x-40 py-12">
      <TrackBeginCheckout
        items={(cart.items ?? []).map(lineItemToTrackItem)}
        value={cart.total}
        analyticsValue={cart.item_total - cart.item_tax_total}
      />
      <PaymentWrapper cart={cart}>
        <CheckoutForm cart={cart} customer={customer} />
      </PaymentWrapper>
      <CheckoutSummary cart={cart} />
    </div>
  )
}
