import { model } from "@medusajs/framework/utils"

/**
 * 一條「某個 Medusa 後台使用者授權給某個 MCP client」的連線。
 *
 * user_id／client_id 都是純文字欄位＋一般索引，不是 Medusa module link——
 * 這個模組的服務永遠是這幾個欄位的查詢入口，用不到 query.graph() 的關聯
 * 展開能力，跟 ecpay-logistics 的 order_id 是同一個理由（見
 * src/modules/ecpay-logistics/models/logistics-order.ts）。
 *
 * client_name 刻意在這裡存一份快照，不是每次都回頭查 McpClient——
 * client 之後改名字不該讓已經存在的連線歷史跟著變。
 */
const McpConnection = model.define("mcp_connection", {
  id: model.id({ prefix: "mcpconn" }).primaryKey(),
  user_id: model.text().index(),
  client_id: model.text().index(),
  client_name: model.text(),
  scopes: model.json(),
  user_agent: model.text().nullable(),
  last_used_at: model.dateTime().nullable(),
  revoked_at: model.dateTime().nullable(),
})

export default McpConnection
