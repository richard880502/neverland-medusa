import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  lookupOrderStatusStep,
  type LookupOrderStatusInput,
} from "./steps/lookup-order-status"

export const lookupOrderStatusWorkflow = createWorkflow(
  "lookup-order-status",
  (input: LookupOrderStatusInput) => {
    const result = lookupOrderStatusStep(input)
    return new WorkflowResponse(result)
  },
)
