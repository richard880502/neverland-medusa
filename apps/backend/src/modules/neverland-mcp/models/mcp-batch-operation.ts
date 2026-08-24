import { model } from "@medusajs/framework/utils"

/**
 * Phase 2（批次商品 draft）的稽核紀錄，對應 issue #1 的
 * 「哪個 Medusa user／透過哪個 Agent／在哪個時間／批次新增或更新了哪些
 * 商品」需求。
 *
 * batch_id 是冪等鍵——commit_product_batch 重送同一個 batch_id 時，要能
 * 查到這筆紀錄直接回舊結果，不會再建一次商品。input_hash 額外比對，避免
 * 同一個 batch_id 被拿去帶不同內容重送。
 */
const McpBatchOperation = model.define("mcp_batch_operation", {
  id: model.id({ prefix: "mcpbatch" }).primaryKey(),
  connection_id: model.text().index(),
  user_id: model.text().index(),
  batch_id: model.text().unique(),
  type: model.text(),
  status: model
    .enum(["prepared", "committing", "completed", "failed", "partial"])
    .default("prepared"),
  input_hash: model.text(),
  create_count: model.number().default(0),
  update_count: model.number().default(0),
  publish_count: model.number().default(0),
  failed_count: model.number().default(0),
  created_product_ids: model.json().nullable(),
  updated_product_ids: model.json().nullable(),
  failed_items: model.json().nullable(),
  started_at: model.dateTime().nullable(),
  completed_at: model.dateTime().nullable(),
})

export default McpBatchOperation
