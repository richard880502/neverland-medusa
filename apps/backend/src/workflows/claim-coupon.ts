import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { issueCouponToCustomerStep } from "./steps/issue-coupon-to-customer"
import { resolvePromotionIdByCodeStep } from "./steps/resolve-promotion-id-by-code"

export type ClaimCouponInput = {
  customerId: string
  code: string
}

/**
 * 會員自助輸入代碼領取——先把代碼換成 promotion id，再交給共用的核心
 * step 處理有效性/去重/寫入。
 */
export const claimCouponWorkflow = createWorkflow(
  "claim-coupon",
  (input: ClaimCouponInput) => {
    const promotionId = resolvePromotionIdByCodeStep({ code: input.code })

    const stepInput = transform(
      { promotionId, input },
      ({ promotionId, input }) => ({
        customerId: input.customerId,
        promotionId,
        source: "self_claim" as const,
      })
    )

    const result = issueCouponToCustomerStep(stepInput)
    return new WorkflowResponse(result)
  }
)
