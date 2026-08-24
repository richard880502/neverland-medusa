import { model } from "@medusajs/framework/utils"

/**
 * 一筆待處理的 OAuth 授權請求。
 *
 * 存在的理由：Medusa 後台 SPA 的 ProtectedRoute 在使用者沒登入時導去
 * /login，登入後只帶回原始網址的 pathname，query string 會整組消失（見
 * node_modules/@medusajs/dashboard 的 login.tsx 只讀
 * location.state?.from?.pathname）。所以 /oauth/authorize 不能把 PKCE
 * challenge、redirect_uri 這些參數塞進 query string 轉交給後台頁面——要先
 * 存成一筆這裡的紀錄，只把這筆紀錄的 id 放進網址的路徑（不是 query
 * string），consent 頁再用這個 id 回頭查完整內容。
 */
const McpAuthorizationRequest = model.define("mcp_authorization_request", {
  id: model.id({ prefix: "mcpreq" }).primaryKey(),
  client_id: model.text(),
  redirect_uri: model.text(),
  code_challenge: model.text(),
  code_challenge_method: model.text(),
  resource: model.text(),
  requested_scopes: model.json(),
  state: model.text().nullable(),
  status: model
    .enum(["pending", "approved", "denied", "expired"])
    .default("pending"),
  expires_at: model.dateTime(),
  consumed_at: model.dateTime().nullable(),
})

export default McpAuthorizationRequest
