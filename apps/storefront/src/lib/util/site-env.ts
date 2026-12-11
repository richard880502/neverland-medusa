// 建置時寫死的站台環境。正式站不用設（預設 production）；staging 映像由
// release.yml 帶 NEXT_PUBLIC_SITE_ENV=staging 建置（見 docs/deploy.md）。
// staging：不載入 GA／Ads／Meta 追蹤碼、robots.txt 全站禁止、頁面加 noindex，
// 避免測試流量弄髒正式站的廣告數據、測試站被搜尋引擎收錄。
export const SITE_ENV =
  process.env.NEXT_PUBLIC_SITE_ENV === "staging" ? "staging" : "production"

export const IS_STAGING = SITE_ENV === "staging"
