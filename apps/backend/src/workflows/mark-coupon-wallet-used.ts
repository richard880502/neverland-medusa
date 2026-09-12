import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  markCouponWalletUsedStep,
  type MarkCouponWalletUsedInput,
} from "./steps/mark-coupon-wallet-used"

export const markCouponWalletUsedWorkflow = createWorkflow(
  "mark-coupon-wallet-used",
  (input: MarkCouponWalletUsedInput) => {
    const result = markCouponWalletUsedStep(input)
    return new WorkflowResponse(result)
  }
)
