/**
 * 已登入會員輸入代碼，把一張優惠券領到自己的錢包裡。
 *
 * 驗證方式跟 change-password/route.ts 同一套：`/store` 前綴預設允許未登入
 * 呼叫，這裡要自己擋，不能假設呼叫端一定帶了有效身分。
 */

import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { claimCouponWorkflow } from "../../../../workflows/claim-coupon"

export const POST = async (
  req: MedusaStoreRequest<{ code?: string }>,
  res: MedusaResponse
): Promise<void> => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能領取優惠券。"
    )
  }

  const code = req.body?.code

  if (typeof code !== "string" || !code.trim()) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "請輸入優惠碼。")
  }

  const { result } = await claimCouponWorkflow(req.scope).run({
    input: { customerId, code: code.trim() },
  })

  res.json({ entry: result })
}
