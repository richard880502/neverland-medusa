import { model } from "@medusajs/framework/utils"

/**
 * OAuth access token（只存雜湊）。15 分鐘效期，跟 neverland-erp 那個已驗證
 * 的實作一致。
 *
 * audience 這一欄存的是「發 token 當下」的 MCP_AUDIENCE 值（見
 * ../lib/audience.ts）——驗證時拿當下的常數跟這個值比對，兩者要完全相等
 * 才算通過。這個常數全程只從 MEDUSA_BACKEND_URL 這個環境變數算一次，不會
 * 在任何地方用 request header 重算，就是為了不要讓這欄跟驗證時的值對不
 * 起來（這正是 neverland-erp 那個「無法建立」bug 最可疑的根因）。
 */
const McpAccessToken = model.define("mcp_access_token", {
  id: model.id({ prefix: "mcpat" }).primaryKey(),
  token_hash: model.text().unique(),
  user_id: model.text().index(),
  connection_id: model.text().index(),
  client_id: model.text(),
  audience: model.text(),
  scopes: model.json(),
  expires_at: model.dateTime(),
  revoked_at: model.dateTime().nullable(),
  last_used_at: model.dateTime().nullable(),
})

export default McpAccessToken
