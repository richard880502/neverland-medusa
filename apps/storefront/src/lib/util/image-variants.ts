// 後台的商品圖會另外存幾種寬度的 WebP（後端 apps/backend/src/lib/image-variants.ts 產生，兩邊寬度要一致）；
// 這裡只負責算出網址，縮圖還沒產生時由 ResponsiveImage 改用原圖；
// 規則見 docs/product-images.md。

/** 可用的縮圖寬度（像素） */
export const IMAGE_VARIANT_WIDTHS = [600, 1200, 1600] as const

// 只有我們自己的儲存桶有縮圖；換網域或測試站用別的網域時加在這裡
const MEDIA_ORIGINS = ["https://staging-media.neverland-shop.com/"]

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

/** 有縮圖的 <img> 會帶這個屬性，讓下面的腳本認得 */
export const VARIANT_FALLBACK_ATTRIBUTE = "data-variant-fallback"

/**
 * 放在 <head> 最前面的小腳本：縮圖載入失敗（新上傳的圖還沒做好縮圖）就拿掉 srcset，
 * 瀏覽器會改載原圖。頁面還沒被 React 接手時 onError 不會觸發，所以要靠這段。
 */
export const VARIANT_FALLBACK_SCRIPT = `document.addEventListener("error",function(e){var t=e.target;if(t&&t.tagName==="IMG"&&t.hasAttribute("${VARIANT_FALLBACK_ATTRIBUTE}")&&t.hasAttribute("srcset")){t.removeAttribute("srcset");t.removeAttribute("sizes")}},true)`

/** 產生 srcset；縮圖網址無法建立時回傳 undefined */
export function imageSrcSet(url: string): string | undefined {
  const parts: string[] = []

  for (const width of IMAGE_VARIANT_WIDTHS) {
    const variantUrl = imageVariantUrl(url, width)
    if (variantUrl === null) {
      return undefined
    }
    parts.push(`${variantUrl} ${width}w`)
  }

  return parts.join(", ")
}
