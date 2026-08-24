import { model } from "@medusajs/framework/utils"

/**
 * 動態註冊進來的 MCP client（RFC 7591）。這個專案只接受 public client
 * （沒有 client secret）——`token_endpoint_auth_method` 固定存 "none"，
 * 純粹是為了讓 /oauth/token 驗證時不用另外查一次規則表。
 */
const McpClient = model.define("mcp_client", {
  id: model.id({ prefix: "mcpclient" }).primaryKey(),
  client_id: model.text().unique(),
  client_name: model.text(),
  redirect_uris: model.json(),
  token_endpoint_auth_method: model.text().default("none"),
})

export default McpClient
