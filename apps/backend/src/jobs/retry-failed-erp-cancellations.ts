import type { MedusaContainer } from "@medusajs/framework/types"

import { NEVERLAND_ERP_SYNC } from "../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../modules/neverland-erp-sync/service"
import { cancelOrderInErpWorkflow } from "../workflows/neverland-erp-sync/cancel-order-in-erp"

export default async function retryFailedErpCancellations(container: MedusaContainer) {
  const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
  const failed = await service.listErpOrderCancellations({ status: "failed" })
  for (const row of failed) {
    await cancelOrderInErpWorkflow(container).run({ input: { order_id: row.order_id } })
  }
}

export const config = { name: "retry-failed-erp-cancellations", schedule: "*/15 * * * *" }
