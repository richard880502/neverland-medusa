import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  requestOrderCancellationStep,
  type RequestOrderCancellationInput,
} from "./steps/request-order-cancellation"

export const requestOrderCancellationWorkflow = createWorkflow(
  "request-order-cancellation",
  (input: RequestOrderCancellationInput) => {
    const result = requestOrderCancellationStep(input)
    return new WorkflowResponse(result)
  }
)
