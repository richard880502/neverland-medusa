import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  confirmCustomerEmailVerificationStep,
  type ConfirmCustomerEmailVerificationInput,
} from "./steps/confirm-customer-email-verification"

export const confirmCustomerEmailVerificationWorkflow = createWorkflow(
  "confirm-customer-email-verification",
  (input: ConfirmCustomerEmailVerificationInput) => {
    const result = confirmCustomerEmailVerificationStep(input)
    return new WorkflowResponse(result)
  }
)
