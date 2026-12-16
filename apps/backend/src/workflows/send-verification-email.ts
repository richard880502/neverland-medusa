/**
 * 寄送「驗證 Email」通知信。由 subscribers/auth-verification-requested.ts
 * 監聽 Medusa Auth Module 內建的 `auth.verification_requested` 事件觸發——
 * 該事件本身只是 `requestVerificationWorkflow` emit 出來的通知（見
 * node_modules/@medusajs/core-flows/dist/auth/workflows/request-verification.js),
 * Medusa 從頭到尾不會自己寄信,這是唯一的寄信管道。
 *
 * 跟 send-password-reset-email.ts 同一個模式,不需要查資料庫。
 */

import { buildVerifyEmailLink } from "../lib/customer-links"
import { emailKeyFromToken } from "../lib/email-key"
import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  email: string
  code: string
}

export const sendVerificationEmailWorkflow = createWorkflow(
  "send-verification-email",
  ({ email, code }: WorkflowInput) => {
    // 同 send-password-reset-email.ts 的說明：URL 組字串運算要包進
    // transform()，不能直接在 workflow constructor 裡算。
    const verifyUrl = transform({ code }, (data) => {
      return buildVerifyEmailLink(data.code)
    })

    const emailKey = transform({ code }, (data) =>
      emailKeyFromToken("verify-email", data.code)
    )

    const notification = sendNotificationStep([
      {
        to: email,
        channel: "email",
        template: "verify-email",
        idempotency_key: emailKey,
        data: { verifyUrl },
      },
    ])

    return new WorkflowResponse({
      notification,
    })
  }
)
