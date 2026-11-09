/**
 * 確認會員的 Email 驗證信連結，並把驗證結果寫回 Medusa 顧客資料。
 *
 * ## 為什麼要自己包一層，不直接用 Medusa 內建的 /auth/verification/confirm
 *
 * Medusa 內建那支路由只負責確認驗證碼本身（回傳 `entity_id`/`verified_at`），
 * 完全不知道「顧客」這個概念——`email_verified_at` 這個欄位是我們自己在
 * Customer 的 metadata 裡加的，不是 Medusa 原生欄位，所以沒有內建端點會
 * 幫你寫這個值。
 *
 * 這之前是由 WordPress 那邊在確認完驗證碼之後，**只有在訪客當下還有登入
 * session 時**才順便呼叫 `/store/customers/me` 補寫這個欄位（見
 * class-member-controller.php 的 render_verify_email()）——如果訪客是換
 * 一台裝置/瀏覽器點信件裡的連結（很常見），這個寫入會被靜靜跳過，
 * Email 就會永遠卡在「已驗證信箱本身，但系統紀錄還是未驗證」的狀態。
 * 這裡直接從驗證碼本身解回 email 去找顧客，不依賴呼叫端有沒有 session，
 * 順便修掉這個問題。
 *
 * ## 為什麼還要 emit 一個事件
 *
 * Email 驗證通過，代表這個人確實掌控這個信箱——這是「把訪客訂單自動過戶
 * 給這個會員」安全上唯一需要的證明（同一個信箱掌控權），所以驗證通過的
 * 這一刻就是觸發自動歸戶的正確時機。但掃描、過戶訂單這件事不應該卡在
 * 這支「確認驗證信」的 API 回應裡讓使用者等——所以只負責 emit 一個事件，
 * 真正過戶的邏輯在 workflows/steps/reattach-guest-orders.ts，由
 * subscribers/customer-email-verified.ts 訂閱後在背景（worker）執行。
 *
 * ## 「Medusa 驗證成功、但這裡之後失敗」是無法重試的
 *
 * `confirmAuthVerification` 一旦成功，Medusa 就把這個驗證碼／auth
 * identity 永久標記為已驗證——之後不管重新請求或提交驗證碼幾次都會被
 * Medusa 直接拒絕（見 @medusajs/auth 的 TokenVerificationProvider），
 * 沒有「重新驗證一次」這個選項。所以如果這行之後（找顧客、寫 metadata、
 * emit 事件）任何一步失敗，這個帳號就會卡在「Medusa 認為已驗證、我們
 * 認為未驗證」的永久不一致狀態，使用者自己無法排除。2026-09-09 部署
 * 空窗期就真的發生過一次（舊版路由把驗證消耗掉了，新版邏輯沒跑到）。
 *
 * 因此下面特別用明確的 log 標記這個失敗情境方便事後搜尋，而修復方式是
 * 後台顧客詳情頁的「修復 Email 驗證狀態」按鈕（見
 * admin/widgets/customer-repair-email-verification.tsx +
 * workflows/repair-customer-email-verification.ts），不是叫使用者重試。
 */

import type { IAuthModuleService, ICustomerModuleService, IEventBusModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

export type ConfirmCustomerEmailVerificationInput = {
  code: string
  codeProvider?: string
}

export type ConfirmCustomerEmailVerificationResult = {
  customerId: string
  email: string
}

export const confirmCustomerEmailVerificationStep = createStep(
  "confirm-customer-email-verification",
  async (input: ConfirmCustomerEmailVerificationInput, { container }) => {
    const authModuleService = container.resolve<IAuthModuleService>(Modules.AUTH)

    // 驗證碼無效/過期時，這裡會直接 throw——不用自己額外判斷，讓錯誤照
    // 原樣往外拋，跟其他呼叫 Auth 模組服務方法的地方（change-customer-password
    // 那支）一致。
    const result = await authModuleService.confirmAuthVerification({
      code: input.code,
      code_provider: input.codeProvider ?? "token",
    })

    // emailpass provider 的 entity_id 就是 email（跟 register/login 用的是
    // 同一個慣例，已經在這個專案其他地方多次確認過）。
    const email = result.entity_id

    const customerModuleService = container.resolve<ICustomerModuleService>(Modules.CUSTOMER)
    const customers = await customerModuleService.listCustomers({
      email,
      has_account: true,
    })

    const customer = customers[0]

    if (!customer) {
      // 理論上不該發生（驗證碼是會員自己申請的，這個信箱底下一定有一筆
      // has_account=true 的顧客）——真的發生的話明確報錯，不要悄悄放行
      // 卻沒有任何顧客紀錄可以標記已驗證。
      const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      logger.error(
        `[confirm-customer-email-verification] 驗證碼確認成功，但找不到 email=${email} 對應的已註冊顧客`
      )
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "驗證成功，但找不到對應的會員資料，請稍後再試或聯絡客服。"
      )
    }

    // `verified_at` 是 Date（或理論上的 null），跟其他地方
    // （原本 WordPress 端寫的 gmdate('c')）統一存成 ISO 8601 字串，
    // PHP 那邊只做真值判斷，格式不影響現有邏輯。
    const verifiedAt = result.verified_at
      ? new Date(result.verified_at).toISOString()
      : new Date().toISOString()

    // 這裡開始，Medusa 那邊已經把驗證永久標記成功、無法重來（見上方
    // docblock）——任何失敗都要用明確、好搜尋的訊息記下來，讓管理員能
    // 用後台的「修復 Email 驗證狀態」按鈕手動補救，而不是要求使用者
    // 重新驗證（因為重新驗證本來就一定會失敗）。
    try {
      await customerModuleService.updateCustomers(customer.id, {
        metadata: {
          ...customer.metadata,
          email_verified_at: verifiedAt,
        },
      })

      const eventModuleService = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
      await eventModuleService.emit({
        name: "customer.email_verified",
        data: { customerId: customer.id, email },
      })
    } catch (error) {
      const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      logger.error(
        `[confirm-customer-email-verification] STUCK_VERIFICATION：` +
          `customer=${customer.id} email=${email} 在 Medusa 端已永久標記為` +
          `已驗證（verified_at=${verifiedAt}），但寫入 email_verified_at ` +
          `或觸發訂單過戶時失敗，且無法重新驗證。請到後台該顧客詳情頁用` +
          `「修復 Email 驗證狀態」按鈕手動補救。原始錯誤：` +
          `${error instanceof Error ? error.message : String(error)}`
      )
      throw error
    }

    return new StepResponse({ customerId: customer.id, email })
  }
)
