import { model } from "@medusajs/framework/utils"

/**
 * OAuth authorization code——只存 SHA-256 雜湊，不存明文（token/code 一律
 * 不落地明文，跟 neverland-erp 那個已驗證的實作一致）。單次使用：消費時
 * 用「selector 帶 used_at: null」的條件更新，避免 race 讓同一個 code 被
 * 換兩次 token。
 */
const McpAuthorizationCode = model.define("mcp_authorization_code", {
  id: model.id({ prefix: "mcpcode" }).primaryKey(),
  code_hash: model.text().unique(),
  user_id: model.text().index(),
  connection_id: model.text().index(),
  client_id: model.text(),
  redirect_uri: model.text(),
  code_challenge: model.text(),
  scopes: model.json(),
  resource: model.text(),
  expires_at: model.dateTime(),
  used_at: model.dateTime().nullable(),
})

export default McpAuthorizationCode
