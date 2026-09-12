import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { issueCouponToCustomerStep } from "./steps/issue-coupon-to-customer"
import { resolvePromotionIdByCodeStep } from "./steps/resolve-promotion-id-by-code"

export type AdminIssueCouponInput = {
  customerId: string
  code: string
  issuedByUserId: string
}

/**
 * 後台直接發一張券給指定顧客——用代碼（不是 Medusa 內部 promotion id），
 * 對管理員來說比較好操作，跟會員自助領取共用同一個「代碼 → promotion id」
 * 查詢 step。真正的驗證/去重/寫入邏輯都在 issueCouponToCustomerStep。
 */
export const adminIssueCouponWorkflow = createWorkflow(
  "admin-issue-coupon",
  (input: AdminIssueCouponInput) => {
    const promotionId = resolvePromotionIdByCodeStep({ code: input.code })

    const stepInput = transform(
      { promotionId, input },
      ({ promotionId, input }) => ({
        customerId: input.customerId,
        promotionId,
        source: "admin_issued" as const,
        issuedBy: input.issuedByUserId,
      })
    )

    const result = issueCouponToCustomerStep(stepInput)
    return new WorkflowResponse(result)
  }
)
