import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { syncStockFromErpWorkflow } from "../workflows/neverland-erp-sync/sync-stock-from-erp"

const pendingSkus = new Set<string>()
let scheduled: ReturnType<typeof setTimeout> | null = null

async function flush(container: MedusaContainer, logger: Logger) {
  const skus = [...pendingSkus]
  pendingSkus.clear()
  scheduled = null
  const { result } = await syncStockFromErpWorkflow(container).run({ input: { skus } })
  if (result.status === "failed") {
    logger.error(`[erp-changed] 同步失敗：${result.reason ?? "未知錯誤"}`)
  }
}

export default async function erpChangedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ skus: string[] }>) {
  for (const sku of data.skus ?? []) pendingSkus.add(sku)
  if (scheduled) return
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  scheduled = setTimeout(() => {
    void flush(container, logger).catch((error) => {
      logger.error(`[erp-changed] ${error instanceof Error ? error.message : String(error)}`)
    })
  }, 2_000)
}

export const config: SubscriberConfig = { event: "neverland.erp.changed" }
