import { MEDIA_ORIGIN, OLD_MEDIA_ORIGIN } from "@lib/util/media-url"

// 後台的商品圖會另外存幾種寬度的 WebP（後端 apps/backend/src/lib/image-variants.ts 產生）；
// 這裡只負責算出網址，縮圖還沒產生時由 ResponsiveImage 改用原圖；
// 規則見 docs/product-images.md。

/** 前台會用到的縮圖寬度（像素）；比這更寬時直接用母檔 */
export const IMAGE_VARIANT_WIDTHS = [600, 1200] as const

/**
 * 母檔在 srcset 裡標的寬度。母檔長邊 2000，直式 4:5 商品照是 1600 寬。
 * 1600 寬的 WebP（畫質 90）實測常比母檔 JPEG 還大，所以最大一級直接給母檔，
 * 也和放大鏡、全螢幕看圖共用同一個快取。
 */
export const MASTER_IMAGE_WIDTH = 1600

// 新舊兩個網址都列在這裡，因為舊購物車和 Plasmic 內容可能還存著舊網址
const MEDIA_ORIGINS = [`${MEDIA_ORIGIN}/`, `${OLD_MEDIA_ORIGIN}/`]

const SOURCE_EXTENSION = /\.(jpe?g|png|webp)$/i
const VARIANT_SUFFIX = /\.w\d+\.webp$/i

/** 產生指定寬度的縮圖網址；不是我們的儲存桶圖片時回傳 null */
export function imageVariantUrl(url: string, width: number): string | null {
  if (
    !MEDIA_ORIGINS.some((origin) => url.startsWith(origin)) ||
    url.includes("?") ||
    url.includes("#") ||
    VARIANT_SUFFIX.test(url) ||
    !SOURCE_EXTENSION.test(url)
  ) {
    return null
  }

  return url.replace(SOURCE_EXTENSION, `.w${width}.webp`)
}

/**
 * 商品卡片的 sizes。電腦版一列 4–5 張，卡片約 260–330px 寬，以 20vw 估算，
 * 2 倍螢幕會挑 600w；寫 25vw 會多抓一級 1200w，檔案大三倍以上。
 */
export const PRODUCT_CARD_IMAGE_SIZES = "(max-width: 1023px) 50vw, 20vw"

/** 有縮圖的 <img> 會帶這個屬性，讓下面的腳本認得 */
export const VARIANT_FALLBACK_ATTRIBUTE = "data-variant-fallback"

/**
 * 放在 <head> 最前面的小腳本：縮圖載入失敗（新上傳的圖還沒做好縮圖）就拿掉 srcset，
 * 瀏覽器會改載原圖。頁面還沒被 React 接手時 onError 不會觸發，所以要靠這段。
 */
export const VARIANT_FALLBACK_SCRIPT = `document.addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="IMG"&&t.hasAttribute("${VARIANT_FALLBACK_ATTRIBUTE}")&&t.hasAttribute("srcset")){t.removeAttribute("srcset");t.removeAttribute("sizes")}},true)`

/** 產生 srcset（各寬度縮圖＋母檔）；縮圖網址無法建立時回傳 undefined */
export function imageSrcSet(url: string): string | undefined {
  const parts: string[] = []

  for (const width of IMAGE_VARIANT_WIDTHS) {
    const variantUrl = imageVariantUrl(url, width)
    if (variantUrl === null) {
      return undefined
    }
    parts.push(`${variantUrl} ${width}w`)
  }
  parts.push(`${url} ${MASTER_IMAGE_WIDTH}w`)

  return parts.join(", ")
}
