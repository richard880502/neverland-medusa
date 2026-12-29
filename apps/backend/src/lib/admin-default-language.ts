// Medusa 後台沒有「預設語言」設定：新瀏覽器一律顯示英文，不看電腦系統的語言，
// 而且第一次開啟就把 en 存進瀏覽器（cookie 和 localStorage 的 `lng`）。
//
// 所以在後台程式載入前，每個瀏覽器設一次繁體中文。已經開過後台的瀏覽器分不出
// en 是自動存的還是自己選的，也一樣切一次；切過就留記號，之後在個人資料改成
// 別的語言都不會再被蓋掉。
//
// `lng` 和先讀 cookie 再讀 localStorage 的順序，出自 @medusajs/dashboard 的
// src/i18n/config.ts。
export const ADMIN_DEFAULT_LANGUAGE = "zhTW"

export const ADMIN_DEFAULT_LANGUAGE_SCRIPT = `
try {
  const key = "neverland-admin-default-language"
  const language = "${ADMIN_DEFAULT_LANGUAGE}"
  if (window.localStorage.getItem(key) !== language) {
    window.localStorage.setItem(key, language)
    window.localStorage.setItem("lng", language)
    document.cookie = "lng=" + language + "; Path=/; SameSite=Strict"
  }
} catch {
  // 瀏覽器不給用 localStorage 時記不住「切過了」，就維持 Medusa 原本的行為。
}
`

export const adminDefaultLanguagePlugin = () => ({
  name: "neverland-admin-default-language",
  transformIndexHtml: () => [
    {
      tag: "script",
      injectTo: "head-prepend" as const,
      children: ADMIN_DEFAULT_LANGUAGE_SCRIPT,
    },
  ],
})
