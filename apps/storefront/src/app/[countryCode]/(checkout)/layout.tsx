import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ChevronDown from "@modules/common/icons/chevron-down"
import Footer from "@modules/layout/templates/footer"
import Nav from "@modules/layout/templates/nav"
import Tracking from "@modules/tracking/components/tracking"
import SearchOverlay from "@modules/search/components/search-overlay"
import { PLASMIC } from "@lib/plasmic/plasmic-init"
import PlasmicClientRoot from "../../../components/plasmic/PlasmicClientRoot"
import HeaderShell from "../../../components/plasmic/HeaderShell"

// 正式站的結帳頁用跟其他頁一樣的頁首、頁尾，這裡也一樣（Plasmic 的「Header」）。
export default async function CheckoutLayout({
  children,
}: {
  children: React.ReactNode
}) {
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
      <div className="w-full bg-white relative small:min-h-screen">
        <div className="content-container pt-6">
          <LocalizedClientLink
            href="/cart"
            className="inline-flex items-center gap-x-1 text-[13px] text-[#777] hover:text-[#333]"
            data-testid="back-to-cart-link"
          >
            <ChevronDown className="rotate-90" size={14} />
            返回購物車
          </LocalizedClientLink>
        </div>
        <div className="relative" data-testid="checkout-container">
          {children}
        </div>
      </div>
      <Footer />
    </>
  )
}
