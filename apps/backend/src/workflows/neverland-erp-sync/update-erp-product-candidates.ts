import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_ERP_SYNC } from "../../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../../modules/neverland-erp-sync/service"

type Input = { ids: string[]; status: "ignored" | "pending" }

const updateCandidatesStep = createStep<Input, { updated: number }, undefined>(
  "update-candidates",
  async (input, { container }) => {
    const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
    for (const id of input.ids) {
      await service.updateErpProductCandidates({ selector: { id }, data: { status: input.status } })
    }
    return new StepResponse({ updated: input.ids.length })
  }
)

export const updateErpProductCandidatesWorkflow = createWorkflow(
  "update-erp-product-candidates",
  (input: Input) => {
    const result = updateCandidatesStep(input)
    return new WorkflowResponse(result)
  }
)
