import { model } from "@medusajs/framework/utils"

const ErpOrderCancellation = model.define("erp_order_cancellation", {
  id: model.id({ prefix: "erpcancel" }).primaryKey(),
  order_id: model.text().unique(),
  status: model.enum(["pending", "completed", "failed"]).default("pending"),
  failed_reason: model.text().nullable(),
  started_at: model.dateTime(),
  completed_at: model.dateTime().nullable(),
})

export default ErpOrderCancellation
