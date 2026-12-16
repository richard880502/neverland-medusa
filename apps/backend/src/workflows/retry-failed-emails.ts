import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { retryFailedEmailsStep } from "./steps/retry-failed-emails"

export const retryFailedEmailsWorkflow = createWorkflow(
  "retry-failed-emails",
  () => new WorkflowResponse(retryFailedEmailsStep())
)
