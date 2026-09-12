/**
 * 管理員手動修復「Email 驗證已在 Medusa 端永久生效、但 email_verified_at
 * 沒寫入 / 訪客訂單沒過戶」的卡住帳號。見
 * workflows/steps/repair-customer-email-verification.ts 的完整說明。
 *
 * 驗證由框架自動處理（/admin 前綴統一套用 authenticate("user", [...])），
 * 這裡不需要、也不該自己加，比照 confirm-manual-refund 那支路由。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { repairCustomerEmailVerificationWorkflow } from "../../../../../workflows/repair-customer-email-verification"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const { result } = await repairCustomerEmailVerificationWorkflow(req.scope).run({
    input: { customerId: req.params.id },
  })

  res.json(result)
}
