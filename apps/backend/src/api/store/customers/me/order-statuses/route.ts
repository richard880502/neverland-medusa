/**
 * POST /store/customers/me/order-statuses 可帶 body：
 * { "order_ids": ["order_01...", "order_02..."] }
 * 回應為 { "statuses": { "order_01...": { ... } } }，每個狀態值的格式
 * 與訪客查詢訂單狀態的 /store/order-status/lookup 相同。
 *
 * 需要登入：/store/customers/me 底下的路徑由 Medusa 統一驗證會員身分。
 * 不是這位會員的訂單不會出現在 statuses 裡。
 */

import type { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { listCustomerOrderStatusesWorkflow } from "../../../../../workflows/list-customer-order-statuses"

export const POST = async (
  req: MedusaStoreRequest<{ order_ids?: unknown }>,
  res: MedusaResponse,
): Promise<void> => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能查看訂單狀態。",
    )
  }

  const { result } = await listCustomerOrderStatusesWorkflow(req.scope).run({
    input: {
      customerId,
      orderIds: req.body?.order_ids,
    },
  })

  res.json({ statuses: result })
}
