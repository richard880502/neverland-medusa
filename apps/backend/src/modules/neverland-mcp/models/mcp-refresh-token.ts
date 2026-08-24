import { model } from "@medusajs/framework/utils"

/**
 * OAuth refresh token（只存雜湊）。30 天效期，用一次就旋轉失效
 * （rotated_at 有值代表已經被換過，不能再用）——同樣沿用 neverland-erp
 * 那個已驗證的設計，防止 refresh token 被重放。
 */
const McpRefreshToken = model.define("mcp_refresh_token", {
  id: model.id({ prefix: "mcprt" }).primaryKey(),
  token_hash: model.text().unique(),
  connection_id: model.text().index(),
  client_id: model.text(),
  scopes: model.json(),
  expires_at: model.dateTime(),
  rotated_at: model.dateTime().nullable(),
  revoked_at: model.dateTime().nullable(),
})

export default McpRefreshToken
