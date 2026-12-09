/**
 * 讓已登入會員在「我的帳號」頁自己更改密碼（不透過忘記密碼寄信流程）。
 *
 * ## 為什麼不能直接沿用 Medusa 內建的 /auth/customer/emailpass/update
 *
 * 這支公開 API 只認得「忘記密碼」流程專用的短效 JWT（payload 帶
 * `purpose: "reset"`，見 @medusajs/core-flows 的
 * generateResetPasswordTokenWorkflow）——實測過用一般登入拿到的 session
 * token（`purpose` 不是 "reset"）去打這支 API，會被驗簽中介層直接擋成
 * `401 Invalid token`，不會走到真正改密碼的邏輯。這不是我們少帶什麼參數，
 * 是這支路由本來就不是設計給「已登入、想順手改密碼」這種情境用的。
 *
 * ## 這裡的做法
 *
 * 既然公開路由行不通，改成直接呼叫 Auth 模組**服務層**的方法（不經過那個
 * 會驗證 JWT purpose 的 HTTP 路由）：
 *   1. `authenticate()` 用「目前密碼」重新驗證一次——這是防止一個被偷走的
 *      登入 session（不知道真正密碼）也能改密碼，也是這個功能唯一的身分
 *      確認機制，不能省略。
 *   2. 驗證通過才呼叫 `updateProvider()` 真的寫入新密碼。
 *
 * 這兩個都是直接呼叫服務方法（不是打 HTTP API），已經實測驗證這條路徑
 * 可行——`updateProvider("emailpass", {entity_id: email, password})`
 * 不會檢查呼叫者是誰、也不驗證 JWT purpose，所以才需要靠上面第 1 步自己
 * 補一道身分確認，不能跳過。
 */

import type { IAuthModuleService, ICustomerModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

export type ChangeCustomerPasswordInput = {
  customerId: string
  currentPassword: string
  newPassword: string
}

export const changeCustomerPasswordStep = createStep(
  "change-customer-password",
  async (input: ChangeCustomerPasswordInput, { container }) => {
    const customerModuleService = container.resolve<ICustomerModuleService>(Modules.CUSTOMER)
    const customer = await customerModuleService.retrieveCustomer(input.customerId, {
      select: ["id", "email"],
    })

    const authModuleService = container.resolve<IAuthModuleService>(Modules.AUTH)

    const authResult = await authModuleService.authenticate("emailpass", {
      body: { email: customer.email, password: input.currentPassword },
    })

    if (!authResult.success) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "目前密碼不正確。")
    }

    const updateResult = await authModuleService.updateProvider("emailpass", {
      entity_id: customer.email,
      password: input.newPassword,
    })

    if (!updateResult.success) {
      const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      logger.error(
        `[change-customer-password] 更新密碼失敗：customer=${input.customerId}｜` +
          `原因=${updateResult.error ?? "未知"}`
      )
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "更改密碼失敗，請稍後再試。")
    }

    return new StepResponse({ success: true })
  }
)
