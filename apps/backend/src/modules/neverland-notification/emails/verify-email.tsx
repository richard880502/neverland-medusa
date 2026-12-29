/**
 * 「驗證您的 Email」通知信——由 subscribers/auth-verification-requested.ts
 * 監聽 Medusa Auth Module 的 `auth.verification_requested` 事件觸發（該事件
 * 本身沒有內建寄信邏輯，見 workflows/send-verification-email.ts 檔頭說明）。
 *
 * 連結有效期 15 分鐘
 * （`TokenVerificationProvider` 預設 900 秒，
 * 見 node_modules/@medusajs/auth/dist/providers/verification/token.js）。
 *
 * 這封信是**只寄信、不擋登入**這個決定的一部分：不驗證也能正常使用會員功能，
 * 這封信純粹是提醒 + 提供驗證連結。
 */

import * as React from "react"

import {
  ACCOUNT_FOOTER,
  EmailButton,
  EmailLayout,
  Paragraph,
} from "./shared/layout"

export interface VerifyEmailProps {
  verifyUrl: string
}

export function verifyEmail({ verifyUrl }: VerifyEmailProps) {
  return (
    <EmailLayout
      preview="驗證您的 Neverland 會員 Email"
      footer={ACCOUNT_FOOTER}
    >
      <Paragraph>
        {"感謝您註冊成為 Neverland 會員！點擊下方按鈕驗證您的 Email 地址："}
      </Paragraph>

      <EmailButton href={verifyUrl}>驗證 Email</EmailButton>

      <Paragraph>
        {"這個連結將於 "}
        <strong>15 分鐘後</strong>
        {
          "失效。您現在已經可以正常使用會員功能，這個步驟只是確認這是您本人的 Email 地址。"
        }
      </Paragraph>
    </EmailLayout>
  )
}

export default verifyEmail
