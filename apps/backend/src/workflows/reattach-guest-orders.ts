import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  reattachGuestOrdersStep,
  type ReattachGuestOrdersInput,
} from "./steps/reattach-guest-orders"

export const reattachGuestOrdersWorkflow = createWorkflow(
  "reattach-guest-orders",
  (input: ReattachGuestOrdersInput) => {
    const result = reattachGuestOrdersStep(input)
    return new WorkflowResponse(result)
  }
)
