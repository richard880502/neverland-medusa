/**
 * 綠界付款完成（OrderResultURL / ClientBackURL）與超商電子地圖選店完成後，
 * 要把客人的瀏覽器帶回「發起的那個前台」。過渡期 WordPress 與 Next.js 兩個
 * 前台共用同一個 Medusa，所以回跳網址由前台在請求裡帶過來，而不是只看後台
 * 設定的單一值。
 *
 * 為了不變成開放式轉址（open redirect），只接受來源（origin）在白名單裡的
 * 網址：STOREFRONT_RETURN_ORIGINS（逗號分隔），沒設定就沿用 STORE_CORS。
 * 不合格的網址一律回 undefined，呼叫端應退回後台設定的預設值。
 */
export function allowedStorefrontOrigins(): string[] {
  const raw = process.env.STOREFRONT_RETURN_ORIGINS || process.env.STORE_CORS || ""
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      try {
        return new URL(s).origin
      } catch {
        return null
      }
    })
    .filter((x): x is string => x !== null)
}

export function safeStorefrontReturnUrl(candidate: unknown): string | undefined {
  if (typeof candidate !== "string" || candidate === "") {
    return undefined
  }
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return undefined
  }
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1"
  if (url.protocol !== "https:" && !isLocal) {
    return undefined
  }
  return allowedStorefrontOrigins().includes(url.origin) ? url.toString() : undefined
}
