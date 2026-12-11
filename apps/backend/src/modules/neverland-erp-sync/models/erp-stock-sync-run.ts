import { model } from "@medusajs/framework/utils"

const ErpStockSyncRun = model.define("erp_stock_sync_run", {
  id: model.id({ prefix: "erpstock" }).primaryKey(),
  status: model.enum(["running", "completed", "failed"]).default("running"),
  scope: model.enum(["full", "partial"]),
  requested_skus: model.text().nullable(),
  adjustment_count: model.number().default(0),
  decreased_count: model.number().default(0),
  failed_reason: model.text().nullable(),
  started_at: model.dateTime(),
  completed_at: model.dateTime().nullable(),
})

export default ErpStockSyncRun
