import "server-only"
import { headers } from "next/headers"
import { getConfiguredBaseURL } from "@lib/util/env"

export const STORE_NAME = "Neverland"

/** IG 和蝦皮用的名稱。只放在給 Google 的品牌資料（alternateName），頁面上不顯示。 */
export const STORE_ALTERNATE_NAME = "Neverland Studio"

/** 首頁給 Google 和連結預覽（LINE、FB 等）的說明，頁面上不顯示。 */
export const STORE_DESCRIPTION = `${STORE_NAME} 是台灣潮流服飾品牌，以塗鴉風格的圖像與字型為主要元素。官方商店販售上衣、外套、長褲，以及帽子、包款等配件。`

/** 官方 IG。頁面連結和給 Google 的品牌資料（sameAs）都用這裡，換帳號只改這一處。 */
export const INSTAGRAM_HANDLE = "neverland.studio_"
export const INSTAGRAM_URL = `https://www.instagram.com/${INSTAGRAM_HANDLE}/`

export const DEFAULT_COUNTRY_CODE = (
  process.env.NEXT_PUBLIC_DEFAULT_REGION || "dk"
).toLowerCase()

const configuredUrl = getConfiguredBaseURL

const originFromHeaders = (get: (name: string) => string | null) => {
  const host = (get("x-forwarded-host") ?? get("host"))?.split(",")[0].trim()
  if (!host) {
    return undefined
  }
  const proto = get("x-forwarded-proto")?.split(",")[0].trim() || "https"
  return `${proto}://${host}`
}

export const getRequestOrigin = (request: Request): string =>
  configuredUrl() ||
  originFromHeaders((name) => request.headers.get(name)) ||
  new URL(request.url).origin

/** Origin for absolute URLs in server components (canonical, JSON-LD, OpenGraph). */
export const getSiteOrigin = async (): Promise<string> => {
  const configured = configuredUrl()
  if (configured) {
    return configured
  }
  const requestHeaders = await headers()
  return originFromHeaders((name) => requestHeaders.get(name)) || "http://localhost:8000"
}

export const listCountryCodes = (
  regions: { countries?: { iso_2?: string | null }[] | null }[]
): string[] =>
  regions.flatMap((region) =>
    (region.countries ?? [])
      .map((country) => country.iso_2?.toLowerCase())
      .filter((code): code is string => Boolean(code))
  )

export const getDefaultCountryCode = (
  regions: { countries?: { iso_2?: string | null }[] | null }[]
) => {
  const codes = listCountryCodes(regions)
  return codes.includes(DEFAULT_COUNTRY_CODE) ? DEFAULT_COUNTRY_CODE : codes[0]
}

/**
 * 首頁的標準網址。預設國家的首頁用根網址（例如 https://neverland-shop.com）：
 * 根網址會直接顯示預設國家的首頁（見 middleware），Google 也選根網址當標準，
 * 所以 canonical、sitemap、結構化資料都跟著用根網址，不要再宣告 /tw。
 * 其他國家的首頁照舊用 /國碼。
 */
export const getHomePageUrl = (
  origin: string,
  countryCode: string,
  regions: { countries?: { iso_2?: string | null }[] | null }[]
) => {
  const code = countryCode.toLowerCase()
  return code === getDefaultCountryCode(regions) ? origin : `${origin}/${code}`
}
