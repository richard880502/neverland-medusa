import { model } from "@medusajs/framework/utils"

/**
 * 訂單同步到 ERP（stockflow-erp）的稽核＋冪等紀錄。
 *
 * `order_id` 是唯一鍵，不是 `operation_id`（不像 McpOrderOperation 那樣讓
 * 呼叫端指定冪等鍵）——因為觸發點是綠界付款回呼（`order.placed` 不能用，
 * 見 sync-order-to-erp.ts 檔頭說明），一筆訂單的付款回呼理論上只會處理一次，
 * 但綠界確實會重送回呼（正常現象），所以要用「這筆訂單同步過了嗎」本身
 * 當冪等鍵，而不是讓呼叫端每次生一個新的操作 id。
 *
 * `status: failed` 的列會被 `src/jobs/retry-failed-erp-sync.ts` 排程掃到
 * 重試，所以 `failed_reason` 要留人看得懂的訊息，不是原始 stack trace。
 */
const ErpOrderSync = model.define("erp_order_sync", {
  id: model.id({ prefix: "erpsync" }).primaryKey(),
  order_id: model.text().unique(),
  status: model.enum(["pending", "completed", "failed"]).default("pending"),
  input_hash: model.text(),
  failed_reason: model.text().nullable(),
  started_at: model.dateTime().nullable(),
  completed_at: model.dateTime().nullable(),
})

export default ErpOrderSync
