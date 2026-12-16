import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  resendOrderEmailStep,
  type ResendOrderEmailInput,
} from "./steps/resend-order-email"

export const resendOrderEmailWorkflow = createWorkflow(
  "resend-order-email",
  (input: ResendOrderEmailInput) =>
    new WorkflowResponse(resendOrderEmailStep(input))
)
