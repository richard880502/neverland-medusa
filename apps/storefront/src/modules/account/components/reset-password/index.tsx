"use client"

import { useActionState } from "react"
import { useSearchParams } from "next/navigation"
import { resetPassword } from "@lib/data/customer"
import { MIN_PASSWORD_LENGTH } from "@lib/util/auth-error"
import {
  AuthHeading,
  PasswordField,
  authButtonClass,
  authLinkClass,
} from "@modules/account/components/auth-field"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

export default function ResetPassword() {
  const token = useSearchParams().get("token") ?? ""
  const [state, formAction] = useActionState(resetPassword, null)

  if (state?.state === "success") {
    return (
      <div className="w-full" data-testid="reset-password-page">
        <div data-testid="reset-password-success">
          <AuthHeading title="密碼已更新">請用新密碼登入。</AuthHeading>
          <LocalizedClientLink href="/account" className={authLinkClass}>
            前往登入
          </LocalizedClientLink>
        </div>
      </div>
    )
  }

  if (!token) {
    return (
      <div className="w-full" data-testid="reset-password-page">
        <AuthHeading title="連結無效">
          這個重設密碼的連結無效，請重新申請一次。
        </AuthHeading>
        <LocalizedClientLink href="/forgot-password" className={authLinkClass}>
          重新申請
        </LocalizedClientLink>
      </div>
    )
  }

  return (
    <div className="w-full" data-testid="reset-password-page">
      <AuthHeading title="設定新密碼" />
      <form action={formAction}>
        <input type="hidden" name="token" value={token} />
        <PasswordField
          id="reset-password"
          label="新密碼"
          name="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
          hint={`至少 ${MIN_PASSWORD_LENGTH} 個字元`}
          data-testid="new-password-input"
        />
        <PasswordField
          id="reset-password-confirm"
          label="再輸入一次新密碼"
          name="password_confirm"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
          data-testid="confirm-password-input"
        />
        <ErrorMessage
          message={state?.error}
          data-testid="reset-password-error"
        />
        <SubmitButton
          className={authButtonClass}
          data-testid="reset-submit"
        >
          更新密碼
        </SubmitButton>
      </form>
    </div>
  )
}
