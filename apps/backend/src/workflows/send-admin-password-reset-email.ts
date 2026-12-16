/**
 * 寄送「管理員重設密碼」通知信。由 subscribers/auth-password-reset.ts 監聽
 * `auth.password_reset` 事件、`data.actor_type === "user"` 時觸發——跟
 * send-password-reset-email.ts（顧客版）是同一個事件來源，但連結要指向
 * Medusa 後台自己的 `/app/reset-password`（見
 * node_modules/@medusajs/dashboard/src/routes/reset-password/reset-password.tsx，
 * 該頁讀取 `?token=` query 參數），不是 WordPress 前台，所以另開一個 workflow
 * 而不是共用同一個。
 */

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

export const sendAdminPasswordResetEmailWorkflow = createWorkflow(
  "send-admin-password-reset-email",
  ({ email, token }: WorkflowInput) => {
    const resetUrl = transform({ token }, (data) => {
      return `${process.env.MEDUSA_BACKEND_URL ?? ""}/app/reset-password?token=${encodeURIComponent(
        data.token
      )}`
    })

    const emailKey = transform({ token }, (data) =>
      emailKeyFromToken("admin-reset-password", data.token)
    )

    const notification = sendNotificationStep([
      {
        to: email,
        channel: "email",
        template: "admin-reset-password",
        idempotency_key: emailKey,
        data: { resetUrl },
      },
    ])

    return new WorkflowResponse({
      notification,
    })
  }
)
