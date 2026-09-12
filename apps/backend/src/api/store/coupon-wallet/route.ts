/**
 * 已登入會員查自己的優惠券錢包，分成可使用／已使用／已失效三組。
 */

import type { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { listCouponWalletWorkflow } from "../../../workflows/list-coupon-wallet"

export const GET = async (
  req: MedusaStoreRequest,
  res: MedusaResponse
): Promise<void> => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能查看優惠券。"
    )
  }

  const { result } = await listCouponWalletWorkflow(req.scope).run({
    input: { customerId },
  })

  res.json({ wallet: result })
}
