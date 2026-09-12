import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  confirmEcpayManualRefundStep,
  type ConfirmEcpayManualRefundInput,
} from "./steps/confirm-ecpay-manual-refund"

export const confirmEcpayManualRefundWorkflow = createWorkflow(
  "confirm-ecpay-manual-refund",
  (input: ConfirmEcpayManualRefundInput) => {
    const result = confirmEcpayManualRefundStep(input)
    return new WorkflowResponse(result)
  }
)
