/**
 * 「管理員重設密碼」通知信——由 subscribers/auth-password-reset.ts 監聽 Medusa
 * Auth Module 的 `auth.password_reset` 事件觸發，`data.actor_type === "user"`
 * 時走這個範本（"customer" 時走 emails/reset-password.tsx，兩者信件內容/連結
 * 目標不同，不能共用）。
 *
 * 跟 reset-password.tsx 是同一套排版風格，差異只在文案（管理員 vs 顧客）跟
 * 連結指向 Medusa 後台自己的 /app/reset-password，不是 WordPress 前台。連結
 * 有效期同樣固定 15 分鐘（RESET_PASSWORD_TOKEN_TTL_SECONDS）。
 */

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Text,
} from "@react-email/components"
import * as React from "react"

export interface AdminResetPasswordEmailProps {
  resetUrl: string
}

export function adminResetPasswordEmail({ resetUrl }: AdminResetPasswordEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>重設您的 Neverland 後台管理密碼</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland 後台管理</Heading>

          <Text style={paragraph}>
            我們收到重設您 Neverland 後台管理帳號密碼的請求。點擊下方按鈕設定新密碼：
          </Text>

          <Button style={button} href={resetUrl}>
            重設密碼
          </Button>

          <Text style={paragraph}>
            這個連結將於 <strong>15 分鐘後</strong>失效。如果不是您本人操作，
            請忽略這封信——您的密碼不會被更動。
          </Text>

          <Hr style={hr} />

          <Text style={footer}>
            這封信由系統自動寄出。這是後台管理帳號的密碼重設信，與顧客會員帳號無關。
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

const main = {
  backgroundColor: "#f6f6f6",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"PingFang TC","Microsoft JhengHei",sans-serif',
}

const container = {
  backgroundColor: "#ffffff",
  margin: "0 auto",
  padding: "32px 24px",
  maxWidth: "560px",
}

const h1 = {
  fontSize: "20px",
  fontWeight: 700,
  color: "#2c2c2c",
  margin: "0 0 24px",
}

const paragraph = {
  fontSize: "14px",
  lineHeight: "1.6",
  color: "#333333",
}

const button = {
  backgroundColor: "#2c2c2c",
  borderRadius: "6px",
  color: "#ffffff",
  fontSize: "14px",
  fontWeight: 700,
  textDecoration: "none",
  textAlign: "center" as const,
  display: "block",
  padding: "12px 20px",
  margin: "20px 0",
}

const hr = {
  borderColor: "#eaeaea",
  margin: "20px 0",
}

const footer = {
  fontSize: "12px",
  lineHeight: "1.6",
  color: "#999999",
}

export default adminResetPasswordEmail
