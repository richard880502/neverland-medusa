/**
 * 「管理員重設密碼」通知信——由 subscribers/auth-password-reset.ts 監聽 Medusa
 * Auth Module 的 `auth.password_reset` 事件觸發，`data.actor_type === "user"`
 * 時走這個範本（"customer" 時走 emails/reset-password.tsx，兩者信件內容/連結
 * 目標不同，不能共用）。連結有效期固定 15 分鐘（RESET_PASSWORD_TOKEN_TTL_SECONDS）。
 */

import * as React from "react"

import { EmailButton, EmailLayout, Paragraph } from "./shared/layout"

export interface AdminResetPasswordEmailProps {
  resetUrl: string
}

export function adminResetPasswordEmail({
  resetUrl,
}: AdminResetPasswordEmailProps) {
  return (
    <EmailLayout
      preview="重設您的 Neverland 後台管理密碼"
      title="Neverland 後台管理"
      footer="這封信由系統自動寄出。這是後台管理帳號的密碼重設信，與顧客會員帳號無關。"
    >
      <Paragraph>
        {
          "我們收到重設您 Neverland 後台管理帳號密碼的請求。點擊下方按鈕設定新密碼："
        }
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

export default adminResetPasswordEmail
