import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { markCustomerEmailVerifiedIfMissingStep } from "./steps/repair-customer-email-verification"
import { reattachGuestOrdersStep } from "./steps/reattach-guest-orders"

export type RepairCustomerEmailVerificationWorkflowInput = {
  customerId: string
}

export const repairCustomerEmailVerificationWorkflow = createWorkflow(
  "repair-customer-email-verification",
  (input: RepairCustomerEmailVerificationWorkflowInput) => {
    const marked = markCustomerEmailVerifiedIfMissingStep(input)

    const reattachInput = transform({ marked }, ({ marked }) => ({
      customerId: marked.customerId,
      email: marked.email,
    }))

    const reattached = reattachGuestOrdersStep(reattachInput)

    const result = transform({ marked, reattached }, ({ marked, reattached }) => ({
      email_verified_at: marked.email_verified_at,
      reattached_order_count: reattached.reattached_order_count,
      removed_guest_customer_count: reattached.removed_guest_customer_count,
    }))

    return new WorkflowResponse(result)
  }
)
