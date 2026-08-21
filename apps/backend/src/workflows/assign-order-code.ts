/**
 * 由 subscribers/order-placed.ts 監聽 `order.placed` 事件觸發，在寄送任何
 * 通知信之前先確保訂單已經有對外顯示用的編號（見
 * workflows/steps/assign-order-code.ts 的完整說明）。
 */

import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { assignOrderCodeStep } from "./steps/assign-order-code"

type WorkflowInput = {
  id: string
}

export const assignOrderCodeWorkflow = createWorkflow(
  "assign-order-code",
  ({ id }: WorkflowInput) => {
    const orderCode = assignOrderCodeStep({ orderId: id })

    return new WorkflowResponse(orderCode)
  }
)
