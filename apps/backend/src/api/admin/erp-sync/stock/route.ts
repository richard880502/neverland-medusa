import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { NEVERLAND_ERP_SYNC } from "../../../../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../../../../modules/neverland-erp-sync/service"
import { syncStockFromErpWorkflow } from "../../../../workflows/neverland-erp-sync/sync-stock-from-erp"

export const GET = async (req: MedusaRequest, res: MedusaResponse): Promise<void> => {
  const service = req.scope.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
  const runs = await service.listErpStockSyncRuns(
    {},
    { order: { started_at: "DESC" }, take: 1 }
  )
  res.json({ run: runs[0] ?? null })
}

export const POST = async (req: MedusaRequest, res: MedusaResponse): Promise<void> => {
  const body = (req.body ?? {}) as { dry_run?: boolean }
  const { result } = await syncStockFromErpWorkflow(req.scope).run({
    input: { dry_run: body.dry_run === true },
  })
  res.status(result.status === "completed" ? 200 : 502).json({ result })
}
