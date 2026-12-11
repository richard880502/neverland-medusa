import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { syncStockFromErpWorkflow } from "../workflows/neverland-erp-sync/sync-stock-from-erp"

export default async function syncStockFromErpJob(container: MedusaContainer) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const { result } = await syncStockFromErpWorkflow(container).run({ input: {} })
  if (result.status === "failed") {
    logger.error(`[erp-stock-sync-job] ${result.reason ?? "同步失敗"}`)
  }
}

export const config = { name: "sync-stock-from-erp", schedule: "*/10 * * * *" }
