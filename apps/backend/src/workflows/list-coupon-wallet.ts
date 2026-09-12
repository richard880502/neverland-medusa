import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import {
  listCouponWalletStep,
  type ListCouponWalletInput,
} from "./steps/list-coupon-wallet"

export const listCouponWalletWorkflow = createWorkflow(
  "list-coupon-wallet",
  (input: ListCouponWalletInput) => {
    const result = listCouponWalletStep(input)
    return new WorkflowResponse(result)
  }
)
