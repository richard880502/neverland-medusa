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
const FALLBACK_PHOTO = "https://staging-media.neverland-shop.com/neverland-products-staging/Short-Cut-Shirt15-scaled-01M9DBWFMG3W5XFNT4YNV5EKHK.jpg"

export default async function AuthPhoto() {
  const banner = await PLASMIC.maybeFetchComponentData(BANNER_COMPONENT).catch(
    () => null
  )

  // Plasmic 會在外面包一層 position: relative 的框，照片要對齊的是這裡的框，所以把中間的都改成 static
  return (
    <div className="relative h-[170px] overflow-hidden rounded-rounded bg-sand-200 small:h-auto small:min-h-[640px] small:rounded-none [&_*:has([data-hero-panel])]:!static">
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
  )
}
