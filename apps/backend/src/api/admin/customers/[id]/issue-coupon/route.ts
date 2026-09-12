/**
 * 管理員在顧客詳情頁直接發一張優惠券給這個顧客。
 *
 * 驗證由框架自動處理（/admin 前綴統一套用 authenticate("user", [...])），
 * 這裡不需要、也不該自己加，比照 repair-email-verification 那支路由。
 */

import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { adminIssueCouponWorkflow } from "../../../../../workflows/admin-issue-coupon"

export const POST = async (
  req: AuthenticatedMedusaRequest<{ code?: string }>,
  res: MedusaResponse
): Promise<void> => {
  const code = req.body?.code

  if (typeof code !== "string" || !code.trim()) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "請輸入要發送的優惠碼。")
  }

  const { result } = await adminIssueCouponWorkflow(req.scope).run({
    input: {
      customerId: req.params.id,
      code: code.trim(),
      issuedByUserId: req.auth_context.actor_id,
    },
  })

  res.json({ entry: result })
}
