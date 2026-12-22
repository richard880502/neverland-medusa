/**
 * 登入相關頁面的照片：跟首頁 banner 連動。
 *
 * 首頁的 banner 在 Plasmic Studio 裡是一個叫「HomeBanner」的元件，首頁和這裡讀
 * 同一份。元件還沒建立或抓不到時，退回固定的一張照片，登入頁不會少一半。
 */
import { PLASMIC } from "@lib/plasmic/plasmic-init"
import ResponsiveImage from "@modules/common/components/responsive-image"
import HeroPanelRoot from "./hero-panel-root"

const BANNER_COMPONENT = "HomeBanner"
const FALLBACK_PHOTO =
  "https://staging-media.neverland-shop.com/neverland-products-staging/04_img_01M9DBX8S14WSNWY8HSV2X1975-01MA0VHQ1A0NWPNMEAXVMW05DN.jpg"

export default async function AuthPhoto() {
  const banner = await PLASMIC.maybeFetchComponentData(BANNER_COMPONENT).catch(
    () => null
  )

  return (
    <div className="relative h-[170px] overflow-hidden rounded-rounded bg-sand-200 small:h-auto small:min-h-[640px] small:rounded-none">
      {/* 內容用絕對定位放進來，banner 裡放了別的東西也不會把登入頁撐高。
          Plasmic 會在外面包 position: relative 的框，改成 static 才會對齊這一層。 */}
      <div className="absolute inset-0 [&_*:has([data-hero-panel])]:!static">
        {banner ? (
          <HeroPanelRoot
            prefetchedData={banner}
            componentName={BANNER_COMPONENT}
          />
        ) : (
          <ResponsiveImage
            src={FALLBACK_PHOTO}
            alt=""
            sizes="(max-width: 1023px) 100vw, 560px"
            loading="eager"
            className="absolute inset-0 h-full w-full object-cover object-[50%_25%]"
          />
        )}
      </div>
    </div>
  )
}
