/**
 * 「驗證您的 Email」通知信——由 subscribers/auth-verification-requested.ts
 * 監聽 Medusa Auth Module 的 `auth.verification_requested` 事件觸發（該事件
 * 本身沒有內建寄信邏輯，見 workflows/send-verification-email.ts 檔頭說明）。
 *
 * 跟 reset-password.tsx 是同一套排版風格。連結有效期 15 分鐘
 * （`TokenVerificationProvider` 預設 900 秒，
 * 見 node_modules/@medusajs/auth/dist/providers/verification/token.js）。
 *
 * 這封信是**只寄信、不擋登入**這個決定的一部分——見 verify-email.tsx 使用端
 * （WordPress 的 [medusa_verify_email] shortcode）的說明：不驗證也能正常
 * 使用會員功能，這封信純粹是提醒 + 提供驗證連結。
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

export interface VerifyEmailProps {
  verifyUrl: string
}

export function verifyEmail({ verifyUrl }: VerifyEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>驗證您的 Neverland 會員 Email</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Text style={paragraph}>
            感謝您註冊成為 Neverland 會員！點擊下方按鈕驗證您的 Email 地址：
          </Text>

          <Button style={button} href={verifyUrl}>
            驗證 Email
          </Button>

          <Text style={paragraph}>
            這個連結將於 <strong>15 分鐘後</strong>失效。您現在已經可以正常使用會員功能，
            這個步驟只是確認這是您本人的 Email 地址。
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

export default verifyEmail
