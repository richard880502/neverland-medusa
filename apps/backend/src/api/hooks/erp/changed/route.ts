import type { IEventBusModuleService } from "@medusajs/framework/types"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

import { verifyErpNotification } from "../../../../modules/neverland-erp-sync/lib/verify-notification"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const rawBody = JSON.stringify(req.body ?? {})
  const timestamp = req.header("X-Neverland-Timestamp") ?? undefined
  const signature = req.header("X-Neverland-Signature") ?? undefined
  if (!verifyErpNotification(
    rawBody,
    timestamp,
    signature,
    process.env.ERP_NOTIFY_SECRET
  )) {
    res.status(401).json({ message: "Invalid signature" })
    return
  }
  const body = (req.body ?? {}) as { skus?: unknown }
  if (!Array.isArray(body.skus) || body.skus.some((sku) => typeof sku !== "string")) {
    res.status(400).json({ message: "Invalid SKU list" })
    return
  }
  const skus = [...new Set(body.skus.map((sku) => sku.trim()).filter(Boolean))].slice(0, 500)
  const eventBus = req.scope.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
  await eventBus.emit({ name: "neverland.erp.changed", data: { skus } })
  res.status(202).json({ accepted: true, count: skus.length })
}
