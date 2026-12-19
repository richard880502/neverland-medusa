import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { notifyStaff } from "../../lib/notify-staff"
import { NEVERLAND_ERP_SYNC } from "../../modules/neverland-erp-sync"
import { cancelOrderInErp } from "../../modules/neverland-erp-sync/lib/erp-client"
import type NeverlandErpSyncModuleService from "../../modules/neverland-erp-sync/service"

export type CancelOrderInErpInput = { order_id: string }
export type CancelOrderInErpResult = {
  status: "skipped_already_canceled" | "completed" | "failed"
  reason?: string
}

const cancelOrderInErpStep = createStep<CancelOrderInErpInput, CancelOrderInErpResult, undefined>(
  "cancel-order-in-erp",
  async (input: CancelOrderInErpInput, { container }) => {
    const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
    const [existing] = await service.listErpOrderCancellations({ order_id: input.order_id })
    if (existing?.status === "completed") {
      return new StepResponse<CancelOrderInErpResult>({ status: "skipped_already_canceled" })
    }
    const record = existing ?? (await service.createErpOrderCancellations([{
      order_id: input.order_id,
      status: "pending",
      started_at: new Date(),
    }]))[0]
    const result = await cancelOrderInErp(container, input.order_id)
    if (result.ok) {
      await service.updateErpOrderCancellations({
        selector: { id: record.id },
        data: { status: "completed", failed_reason: null, completed_at: new Date() },
      })
      return new StepResponse<CancelOrderInErpResult>({ status: "completed" })
    }
    await service.updateErpOrderCancellations({
      selector: { id: record.id },
      data: { status: "failed", failed_reason: result.reason, completed_at: new Date() },
    })
    await notifyStaff(container, {
      title: "訂單取消未同步到 ERP",
      description: `訂單 ${input.order_id} 沖回 ERP 失敗：${result.reason}`,
    })
    return new StepResponse<CancelOrderInErpResult>({ status: "failed", reason: result.reason })
  }
)

export const cancelOrderInErpWorkflow = createWorkflow(
  "cancel-order-in-erp",
  (input: CancelOrderInErpInput) => {
    const result = cancelOrderInErpStep(input)
    return new WorkflowResponse(result)
  }
)
