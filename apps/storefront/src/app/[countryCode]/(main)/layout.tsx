import { Metadata } from "next"

import { listCartOptions, retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import { getBaseURL } from "@lib/util/env"
import { StoreCartShippingOption } from "@medusajs/types"
import CartMismatchBanner from "@modules/layout/components/cart-mismatch-banner"
import Footer from "@modules/layout/templates/footer"
import Nav from "@modules/layout/templates/nav"
import FreeShippingPriceNudge from "@modules/shipping/components/free-shipping-price-nudge"
import { PLASMIC } from "@lib/plasmic/plasmic-init"
import PlasmicClientRoot from "../../../components/plasmic/PlasmicClientRoot"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

export default async function PageLayout(props: { children: React.ReactNode }) {
  const customer = await retrieveCustomer()
  const cart = await retrieveCart()
  let shippingOptions: StoreCartShippingOption[] = []

  if (cart) {
    const { shipping_options } = await listCartOptions()

    shippingOptions = shipping_options
  }

  // 頁首在 Plasmic Studio 裡是一個叫「Header」的元件（裡面放 Site Header）。
  // 還沒建立或抓不到時退回原本寫死的 Nav，頁首永遠不會消失。
  // 跟正式站一樣不固定在畫面頂端，往下捲就跟著捲走。
  const headerData = await PLASMIC.maybeFetchComponentData("Header").catch(
    () => null
  )

  return (
    <>
      {headerData ? (
        <div className="relative z-50 [&>*]:!w-full [&>*]:!max-w-none">
          <PlasmicClientRoot prefetchedData={headerData} componentName="Header" />
        </div>
      ) : (
        <Nav />
      )}
      {customer && cart && (
        <CartMismatchBanner customer={customer} cart={cart} />
      )}

      {cart && (
        <FreeShippingPriceNudge
          variant="popup"
          cart={cart}
          shippingOptions={shippingOptions}
        />
      )}
      {props.children}
      <Footer />
    </>
  )
}
