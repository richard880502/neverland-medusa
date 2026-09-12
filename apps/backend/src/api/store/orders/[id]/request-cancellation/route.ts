/**
 * 會員在「我的訂單」頁提出取消訂單請求。
 *
 * 需要登入：`/store` 前綴預設是 `authenticate("customer", ["bearer",
 * "session"], { allowUnauthenticated: true })`（見 @medusajs/framework 的
 * router.js），也就是說**未登入也能打到這個路由**，只是 `req.auth_context`
 * 不會有值——這裡要自己擋，不能假設呼叫端一定帶了有效身分。
 *
 * 這個端點本身**不會取消訂單**，只登記請求＋通知管理員，實際取消與退款
 * 只能由管理員在 Medusa 後台親自操作觸發（見 request-order-cancellation.ts
 * 的說明）。
 */

import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { requestOrderCancellationWorkflow } from "../../../../../workflows/request-order-cancellation"

export const POST = async (
  req: MedusaStoreRequest<{ reason?: string }>,
  res: MedusaResponse
): Promise<void> => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能提出取消訂單請求。"
    )
  }

  const rawReason = req.body?.reason
  const reason =
    typeof rawReason === "string" && rawReason.trim() !== ""
      ? rawReason.trim().slice(0, 500)
      : undefined

  const { result } = await requestOrderCancellationWorkflow(req.scope).run({
    input: {
      orderId: req.params.id,
      customerId,
      reason,
    },
  })

  res.json({ requested_at: result.requested_at })
}
