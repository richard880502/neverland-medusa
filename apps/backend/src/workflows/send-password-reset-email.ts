/**
 * 寄送「重設密碼」通知信。由 subscribers/auth-password-reset.ts 監聽 Medusa
 * Auth Module 內建的 `auth.password_reset` 事件觸發——該事件本身只是
 * `generateResetPasswordTokenWorkflow` emit 出來的通知（見
 * node_modules/@medusajs/core-flows/dist/auth/workflows/generate-reset-password-token.js），
 * Medusa 從頭到尾不會自己寄信,這是唯一的寄信管道。
 *
 * 不需要 useQueryGraphStep 查資料庫——subscriber 收到的事件 payload 已經直接
 * 帶了 email(entity_id) 跟 reset token,跟 send-order-confirmation.ts 需要
 * 反查訂單資料的情況不同。
 */

import { buildPasswordResetLink } from "../lib/customer-links"
import { emailKeyFromToken } from "../lib/email-key"
import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  email: string
  token: string
}

export const sendPasswordResetEmailWorkflow = createWorkflow(
  "send-password-reset-email",
  ({ email, token }: WorkflowInput) => {
    // 依這個專案的 workflow lint 規則（@medusajs/no-conditional-expressions-in-workflow／
    // no-direct-variable-mutation-in-workflow）：workflow constructor 裡的
    // 陳述式只在「定義時」跑一次，不是每次執行都重新算——`??`／樣板字串運算
    // 都要包進 transform() 才會在真正執行時才計算，跟
    // generate-reset-password-token.js 官方原始碼用同一個模式。
    const resetUrl = transform({ token }, (data) => {
      return buildPasswordResetLink(data.token)
    })

    const emailKey = transform({ token }, (data) =>
      emailKeyFromToken("reset-password", data.token)
    )

    const notification = sendNotificationStep([
      {
        to: email,
        channel: "email",
        template: "reset-password",
        idempotency_key: emailKey,
        data: { resetUrl },
      },
    ])

    return new WorkflowResponse({
      notification,
    })
  }
)
