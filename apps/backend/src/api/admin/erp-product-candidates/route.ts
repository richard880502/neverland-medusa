import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { NEVERLAND_ERP_SYNC } from "../../../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../../../modules/neverland-erp-sync/service"
import { createErpProductDraftsWorkflow } from "../../../workflows/neverland-erp-sync/create-erp-product-drafts"
import { updateErpProductCandidatesWorkflow } from "../../../workflows/neverland-erp-sync/update-erp-product-candidates"

export const GET = async (req: MedusaRequest, res: MedusaResponse): Promise<void> => {
  const service = req.scope.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
  const status = typeof req.query.status === "string" ? req.query.status : undefined
  const candidates = await service.listErpProductCandidates(
    status ? { status: status as "pending" | "linked" | "ignored" } : {},
    { order: { first_seen_at: "DESC" } }
  )
  res.json({ candidates })
}

export const POST = async (req: MedusaRequest, res: MedusaResponse): Promise<void> => {
  const body = (req.body ?? {}) as { action?: string; candidate_ids?: unknown }
  if (!Array.isArray(body.candidate_ids) || body.candidate_ids.some((id) => typeof id !== "string")) {
    res.status(400).json({ message: "請選擇 ERP 商品" })
    return
  }
  const ids = [...new Set(body.candidate_ids)] as string[]
  if (body.action === "ignore") {
    await updateErpProductCandidatesWorkflow(req.scope).run({ input: { ids, status: "ignored" } })
    res.json({ ignored: ids.length })
    return
  }
  if (body.action === "create_drafts") {
    const { result } = await createErpProductDraftsWorkflow(req.scope).run({
      input: { candidate_ids: ids },
    })
    res.json({ result })
    return
  }
  res.status(400).json({ message: "未知動作" })
}
