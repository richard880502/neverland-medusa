/**
 * 「重設密碼」通知信——由 subscribers/auth-password-reset.ts 監聽 Medusa Auth
 * Module 的 `auth.password_reset` 事件觸發（該事件本身沒有內建寄信邏輯，見
 * workflows/send-password-reset-email.ts 檔頭說明）。
 *
 * 連結有效期固定 15 分鐘（`generateResetPasswordTokenWorkflow` 的
 * RESET_PASSWORD_TOKEN_TTL_SECONDS，見
 * node_modules/@medusajs/core-flows/dist/auth/workflows/generate-reset-password-token.js）。
 */

import * as React from "react"

import {
  ACCOUNT_FOOTER,
  EmailButton,
  EmailLayout,
  Paragraph,
} from "./shared/layout"

export interface ResetPasswordEmailProps {
  resetUrl: string
}

export function resetPasswordEmail({ resetUrl }: ResetPasswordEmailProps) {
  return (
    <EmailLayout preview="重設您的 Neverland 密碼" footer={ACCOUNT_FOOTER}>
      <Paragraph>
        {"我們收到重設您 Neverland 會員密碼的請求。點擊下方按鈕設定新密碼："}
      </Paragraph>

      <EmailButton href={resetUrl}>重設密碼</EmailButton>

      <Paragraph>
        {"這個連結將於 "}
        <strong>15 分鐘後</strong>
        {"失效。如果不是您本人操作，請忽略這封信——您的密碼不會被更動。"}
      </Paragraph>
    </EmailLayout>
  )
}

export default resetPasswordEmail
