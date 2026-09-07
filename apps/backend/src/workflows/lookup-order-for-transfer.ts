import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  lookupOrderForTransferStep,
  type LookupOrderForTransferInput,
} from "./steps/lookup-order-for-transfer"

export const lookupOrderForTransferWorkflow = createWorkflow(
  "lookup-order-for-transfer",
  (input: LookupOrderForTransferInput) => {
    const orderId = lookupOrderForTransferStep(input)
    return new WorkflowResponse(orderId)
  }
)
