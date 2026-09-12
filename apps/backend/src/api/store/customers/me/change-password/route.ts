/**
 * 讓已登入會員更改自己的密碼。
 *
 * 需要登入：`/store` 前綴預設是 `authenticate("customer", ["bearer",
 * "session"], { allowUnauthenticated: true })`（見 @medusajs/framework 的
 * router.js），未登入也能打到這個路由，只是 `req.auth_context` 不會有值
 * ——這裡要自己擋，不能假設呼叫端一定帶了有效身分。
 *
 * 見 workflows/steps/change-customer-password.ts 的說明：這裡刻意不沿用
 * Medusa 內建的 /auth/customer/emailpass/update（那支只認忘記密碼流程的
 * 專用 token），改成呼叫 Auth 模組服務層方法，並要求呼叫端附上目前密碼
 * 重新驗證身分。
 */

import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { changeCustomerPasswordWorkflow } from "../../../../../workflows/change-customer-password"

export const POST = async (
  req: MedusaStoreRequest<{ current_password?: string; new_password?: string }>,
  res: MedusaResponse
): Promise<void> => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能更改密碼。"
    )
  }

  const currentPassword = req.body?.current_password
  const newPassword = req.body?.new_password

  if (typeof currentPassword !== "string" || !currentPassword) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "請輸入目前的密碼。")
  }

  if (typeof newPassword !== "string" || newPassword.length < 8) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "新密碼至少需要 8 個字元。")
  }

  await changeCustomerPasswordWorkflow(req.scope).run({
    input: { customerId, currentPassword, newPassword },
  })

  res.json({ success: true })
}
