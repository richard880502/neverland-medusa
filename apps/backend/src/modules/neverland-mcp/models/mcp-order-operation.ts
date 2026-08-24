import { model } from "@medusajs/framework/utils"

/**
 * Phase 4（訂單寫入）的稽核紀錄。跟 McpBatchOperation 不共用同一張表——
 * 訂單寫入的稽核形狀（order_id、退款金額、fulfillment 的 items）跟商品
 * 批次的形狀（建立/更新的 product id 清單、counts）完全不同，硬塞在一起
 * 只會讓一堆欄位對訂單列永遠是 null。`type` 用 enum，不像
 * McpBatchOperation 的 `type` 留白——這裡的工具集固定且小，不需要預留
 * 擴充空間。
 *
 * operation_id 是冪等鍵，跟 McpBatchOperation 的 batch_id 同角色。
 */
const McpOrderOperation = model.define("mcp_order_operation", {
  id: model.id({ prefix: "mcpord" }).primaryKey(),
  connection_id: model.text().index(),
  user_id: model.text().index(),
  operation_id: model.text().unique(),
  order_id: model.text().index(),
  type: model.enum([
    "update_metadata",
    "create_fulfillment",
    "create_shipment",
    "cancel_order",
    "create_refund",
  ]),
  status: model.enum(["pending", "completed", "failed"]).default("pending"),
  input_hash: model.text(),
  input_snapshot: model.json().nullable(),
  result_snapshot: model.json().nullable(),
  failed_reason: model.text().nullable(),
  started_at: model.dateTime().nullable(),
  completed_at: model.dateTime().nullable(),
})

export default McpOrderOperation
