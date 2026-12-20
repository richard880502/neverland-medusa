import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  listCustomerOrderStatusesStep,
  type ListCustomerOrderStatusesInput,
} from "./steps/list-customer-order-statuses"

export const listCustomerOrderStatusesWorkflow = createWorkflow(
  "list-customer-order-statuses",
  (input: ListCustomerOrderStatusesInput) => {
    const result = listCustomerOrderStatusesStep(input)
    return new WorkflowResponse(result)
  },
)
