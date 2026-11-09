/**
 * 手動修復「Medusa 已經把某個 auth identity 標記為永久已驗證，但我們自己的
 * email_verified_at + 訪客訂單過戶卻沒有跑到」這種卡住的狀態。
 *
 * ## 為什麼會需要這個
 *
 * `confirm-customer-email-verification.ts` 的正常流程是：
 *   1. 呼叫 Medusa 內建 `confirmAuthVerification`（把驗證碼標記為已使用、
 *      永久生效，這一步 Medusa 自己不能重來——見該檔案docblock）
 *   2. 寫入 `customer.metadata.email_verified_at`
 *   3. emit `customer.email_verified` 觸發訪客訂單過戶
 *
 * 如果第 1 步成功、但第 2 或第 3 步因為任何原因失敗或沒跑到（例如部署
 * 空窗期打到舊版路由、瞬斷、race condition），這個帳號就會永久卡住：
 * Medusa 認定「已經驗證過了」，不會再核發或接受任何新的驗證碼，使用者
 * 自己不管再怎麼重新驗證都只會拿到「驗證碼無效或已使用」的錯誤，沒有
 * 自救的辦法（實際發生過一次：2026-09-09 部署空窗期）。
 *
 * 這支 step 只負責「補寫 email_verified_at」這一半，實際過戶邏輯沿用
 * 既有的 `reattachGuestOrdersStep`（見 workflows/repair-customer-email
 * -verification.ts 怎麼把兩者組成一個 workflow）——不在 step 裡面呼叫
 * 另一個 workflow 的 `.run()`，跟這個專案其他地方（reattach-guest-orders
 * 本身）的組合方式一致。
 *
 * 冪等設計：已經有 `email_verified_at` 就不覆寫，下游的過戶 step 本身
 * 也是冪等的（找不到訪客顧客就什麼都不做），對同一個顧客重複執行是安全的。
 */

import type { ICustomerModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

export type MarkCustomerEmailVerifiedIfMissingInput = {
  customerId: string
}

export type MarkCustomerEmailVerifiedIfMissingResult = {
  customerId: string
  email: string
  email_verified_at: string
}

export const markCustomerEmailVerifiedIfMissingStep = createStep(
  "mark-customer-email-verified-if-missing",
  async (input: MarkCustomerEmailVerifiedIfMissingInput, { container }) => {
    const customerModuleService = container.resolve<ICustomerModuleService>(Modules.CUSTOMER)

    const customer = await customerModuleService.retrieveCustomer(input.customerId)

    if (!customer.has_account) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "此顧客不是已註冊會員（has_account=false），不需要修復 Email 驗證狀態。"
      )
    }

    if (!customer.email) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "此顧客沒有 email，無法比對訪客訂單。"
      )
    }

    const existingVerifiedAt = (customer.metadata?.email_verified_at as string | undefined) ?? null
    const verifiedAt = existingVerifiedAt ?? new Date().toISOString()

    if (!existingVerifiedAt) {
      await customerModuleService.updateCustomers(customer.id, {
        metadata: {
          ...customer.metadata,
          email_verified_at: verifiedAt,
        },
      })
    }

    return new StepResponse({
      customerId: customer.id,
      email: customer.email,
      email_verified_at: verifiedAt,
    })
  }
)
