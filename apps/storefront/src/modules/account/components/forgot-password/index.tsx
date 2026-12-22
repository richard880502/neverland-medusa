"use client"

import { useActionState } from "react"
import { requestPasswordReset } from "@lib/data/customer"
import {
  AuthField,
  AuthHeading,
  authButtonClass,
  authLinkClass,
  authNoticeClass,
} from "@modules/account/components/auth-field"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

export default function ForgotPassword() {
  const [state, formAction] = useActionState(requestPasswordReset, null)

  return (
    <div className="w-full" data-testid="forgot-password-page">
      <AuthHeading title="忘記密碼">
        輸入註冊時用的 Email，我們會寄一封重設密碼的信給你。
      </AuthHeading>

      {state?.state === "sent" ? (
        <div className={authNoticeClass} data-testid="forgot-password-sent">
          如果這個 Email 有註冊過，重設密碼的信會在幾分鐘內寄到。沒收到的話，請先看看垃圾郵件匣。
        </div>
      ) : (
        <form action={formAction}>
          <AuthField
            id="forgot-email"
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
            data-testid="forgot-email-input"
          />
          <ErrorMessage
            message={state?.error}
            data-testid="forgot-password-error"
          />
          <SubmitButton
            className={authButtonClass}
            data-testid="forgot-submit"
          >
            寄出重設信
          </SubmitButton>
        </form>
      )}

      <LocalizedClientLink
        href="/account"
        className={`mt-5 inline-block ${authLinkClass}`}
      >
        返回登入
      </LocalizedClientLink>
    </div>
  )
}
