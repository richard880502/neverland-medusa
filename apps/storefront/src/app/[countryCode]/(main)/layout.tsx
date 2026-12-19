import { Metadata } from "next"

import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import { getBaseURL } from "@lib/util/env"
import CartMismatchBanner from "@modules/layout/components/cart-mismatch-banner"
import Footer from "@modules/layout/templates/footer"
import Nav from "@modules/layout/templates/nav"
import Tracking from "@modules/tracking/components/tracking"
import SearchOverlay from "@modules/search/components/search-overlay"
import { PLASMIC } from "@lib/plasmic/plasmic-init"
import PlasmicClientRoot from "../../../components/plasmic/PlasmicClientRoot"
import HeaderShell from "../../../components/plasmic/HeaderShell"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

export default async function PageLayout(props: { children: React.ReactNode }) {
  const customer = await retrieveCustomer()
  // 正式站沒有右下角的「Unlock Free Shipping」免運提示，這裡也不放。
  const cart = await retrieveCart()

  // 頁首在 Plasmic Studio 裡是一個叫「Header」的元件（裡面放 Site Header）。
  // 還沒建立或抓不到時退回原本寫死的 Nav，頁首永遠不會消失。
  // 跟正式站一樣：首頁的頁首跟著捲走，其他頁固定在上方（HeaderShell）。
  const headerData = await PLASMIC.maybeFetchComponentData("Header").catch(
    () => null
  )

  return (
    <>
      <Tracking />
      {headerData ? (
        <HeaderShell>
          <PlasmicClientRoot prefetchedData={headerData} componentName="Header" />
        </HeaderShell>
      ) : (
        <Nav />
      )}
      {/* 浮動搜尋視窗：頁首的放大鏡在原頁面打開它（docs/storefront-search.md） */}
      <SearchOverlay />
      {customer && cart && (
        <CartMismatchBanner customer={customer} cart={cart} />
      )}

      {props.children}
      <Footer />
    </>
  )
}
