/**
 * 「重設密碼」通知信——由 subscribers/auth-password-reset.ts 監聽 Medusa Auth
 * Module 的 `auth.password_reset` 事件觸發（該事件本身沒有內建寄信邏輯，見
 * workflows/send-password-reset-email.ts 檔頭說明）。
 *
 * 跟 order-placed.tsx／await-payment.tsx 是同一套排版風格。連結有效期固定
 * 15 分鐘（`generateResetPasswordTokenWorkflow` 的 RESET_PASSWORD_TOKEN_TTL_SECONDS，
 * 見 node_modules/@medusajs/core-flows/dist/auth/workflows/generate-reset-password-token.js）。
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

export interface ResetPasswordEmailProps {
  resetUrl: string
}

export function resetPasswordEmail({ resetUrl }: ResetPasswordEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>重設您的 Neverland 密碼</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Text style={paragraph}>
            我們收到重設您 Neverland 會員密碼的請求。點擊下方按鈕設定新密碼：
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
            這封信由系統自動寄出，若對帳號有任何問題，歡迎直接回覆這封信與我們聯繫。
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

export default resetPasswordEmail
