import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import type { DeliveryReport } from "../modules/email-delivery-report/lib/resend-event"
import { recordEmailDeliveryStep } from "./steps/record-email-delivery"

export const recordEmailDeliveryWorkflow = createWorkflow(
  "record-email-delivery",
  (input: DeliveryReport) =>
    new WorkflowResponse(recordEmailDeliveryStep(input))
)
