import Medusa from "@medusajs/js-sdk"

/**
 * 後台擴充頁面用的 API client。
 *
 * 為什麼要自己建一個：Medusa dashboard 內部雖然有一個 `sdk` 實例，但它
 * **沒有對外匯出**（`@medusajs/dashboard` 的 lib.d.ts 只匯出 table/cell 相關
 * 的東西），所以擴充頁面必須自建。
 *
 * `auth.type: "session"` 會讓底層 fetch 自動帶上 `credentials: "include"`，
 * 沿用後台既有的登入 session，不需要自己處理 token。
 *
 * baseUrl 固定用 "/"：後台是由 Medusa 自己掛在 `/app` 提供的，跟 API 同源，
 * 相對路徑一定打得到。刻意不用 `import.meta.env`，因為專案主要的 tsconfig
 * 輸出 CommonJS，用 import.meta 會過不了型別檢查。
 */
export const sdk = new Medusa({
  baseUrl: "/",
  auth: { type: "session" },
})
