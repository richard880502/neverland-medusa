import { OWN_SITE_HOSTNAME } from "@lib/util/external-link"

// 行銷／分析追蹤設定。這些編號都是公開的（正式站原始碼裡就看得到），
// 所以直接寫在程式裡，不用環境變數。內容對應正式站 neverland-shop.com：
// GTM 由 Google Site Kit 插入、Ads 由 Google for WooCommerce、Pixel 由官方 Facebook 外掛。
/**
 * 只有用這些網域開的頁面才送追蹤（完全相同才算，子網域不算）。
 * 本機預覽（localhost）、用 IP 或其他網域開的站都不送，測試流量才不會算進正式的報表。
 * www 會轉到主網域，所以不用列。要在本機試追蹤時，暫時把 "localhost" 加進來，不要 commit。
 */
export const TRACKING_HOSTNAMES = [OWN_SITE_HOSTNAME]

export const GTM_ID = "GTM-KLC8FW9M"
// 店家 Google 帳號自己的 GA4（2026-12-21 建立）。頁面瀏覽由程式送，見 docs/tracking.md。
export const GA4_MEASUREMENT_ID = "G-847PCVDMY5"
// 舊站沿用的 GA4：店家帳號看不到、擁有者不明，頁面瀏覽由 GTM 送。
// 找到擁有者或確定不要舊資料後，連同 GA4_SEND_TO 裡的這一個一起刪掉。
export const GA4_LEGACY_MEASUREMENT_ID = "G-CZGFSY4W1Y"
/** 電商與搜尋事件同時送到新舊兩個 GA4 */
export const GA4_SEND_TO = [GA4_MEASUREMENT_ID, GA4_LEGACY_MEASUREMENT_ID]
export const GOOGLE_ADS_ID = "AW-18590776231"
export const GOOGLE_ADS_PURCHASE_LABEL = "drjcCPST0r0dEKf34qBF"
export const GOOGLE_ADS_PURCHASE_SEND_TO = `${GOOGLE_ADS_ID}/${GOOGLE_ADS_PURCHASE_LABEL}`
export const META_PIXEL_ID = "1924498948030290"

export const GOOGLE_SITE_VERIFICATION =
  "NC22P751rOmsAb9fMnmavpQp8wkMeVwCo5idjGGGqmE"
export const FACEBOOK_DOMAIN_VERIFICATION = "2f12et6j9eu1b6200aryosikc1s7w7"

export const TRACKING_CURRENCY = "TWD"
