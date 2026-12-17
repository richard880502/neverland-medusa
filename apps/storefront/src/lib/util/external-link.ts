/** 我們自己的網域（含子網域）；其他網站的連結在商品說明裡一律開新分頁 */
export const OWN_SITE_HOSTNAME = "neverland-shop.com"

/**
 * 判斷一個 href 是不是外站連結。
 *
 * 只有「完整的 http(s) 網址」而且主機不是我們自己的網域（含子網域）時才算外站；
 * 相對路徑、站內網址、解析不起來的字串一律回傳 false。
 *
 * 純字串運算、不 import 任何 Next.js 的東西，所以 sanitizer（在 server
 * component 裡跑）跟測試都能直接 import。
 */
export function isExternalHref(href: string): boolean {
  if (!href || typeof href !== "string") {
    return false
  }

  let url: URL
  try {
    url = new URL(href.trim())
  } catch {
    return false
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return false
  }

  const hostname = url.hostname.toLowerCase()
  if (hostname === OWN_SITE_HOSTNAME) {
    return false
  }
  if (hostname.endsWith(`.${OWN_SITE_HOSTNAME}`)) {
    return false
  }

  return true
}
