import { model } from "@medusajs/framework/utils"

const ErpProductCandidate = model.define("erp_product_candidate", {
  id: model.id({ prefix: "erpcandidate" }).primaryKey(),
  sku: model.text().unique(),
  name: model.text(),
  size: model.text().nullable(),
  list_price: model.number().nullable(),
  erp_active: model.boolean().default(true),
  warehouse: model.number().default(0),
  status: model.enum(["pending", "linked", "ignored"]).default("pending"),
  linked_product_id: model.text().nullable(),
  linked_list_price: model.number().nullable(),
  first_seen_at: model.dateTime(),
})

export default ErpProductCandidate
