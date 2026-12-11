import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { NEVERLAND_ERP_SYNC } from "../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../modules/neverland-erp-sync/service"
import { cancelOrderInErpWorkflow } from "../workflows/neverland-erp-sync/cancel-order-in-erp"

export default async function orderCanceledErpSyncHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
  const [sync] = await service.listErpOrderSyncs({ order_id: data.id })
  if (sync?.status !== "completed") return
  const { result } = await cancelOrderInErpWorkflow(container).run({ input: { order_id: data.id } })
  if (result.status === "failed") {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    logger.error(`[order-canceled-erp-sync] order=${data.id} ${result.reason}`)
  }
}

export const config: SubscriberConfig = { event: "order.canceled" }
