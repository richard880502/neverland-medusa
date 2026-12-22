"use client"

import { useActionState } from "react"
import { login } from "@lib/data/customer"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import {
  AuthField,
  PasswordField,
  authButtonClass,
  authLinkClass,
  authNoticeClass,
} from "@modules/account/components/auth-field"

export default function Login() {
  const [message, formAction] = useActionState(login, null)

  return (
    <div
      className="w-full small:flex small:flex-1 small:flex-col"
      data-testid="login-page"
    >
      {message?.state === "verification_required" && (
        <div
          className={authNoticeClass}
          data-testid="login-verification-message"
        >
          我們已將驗證連結寄到 <strong>{message.email}</strong>
          ，請先點信中的連結完成驗證，再回來登入。
        </div>
      )}
      <form action={formAction} className="w-full">
        <AuthField
          id="login-email"
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          data-testid="email-input"
        />
        <PasswordField
          id="login-password"
          label="密碼"
          name="password"
          autoComplete="current-password"
          required
          data-testid="password-input"
          aside={
            <LocalizedClientLink
              href="/forgot-password"
              className={authLinkClass}
              data-testid="forgot-password-link"
            >
              忘記密碼？
            </LocalizedClientLink>
          }
        />
        <ErrorMessage
          error={message?.state === "error" ? message.error : null}
          data-testid="login-error-message"
        />
        <SubmitButton className={authButtonClass} data-testid="sign-in-button">
          登入
        </SubmitButton>
      </form>
      <div className="mt-6 border-t border-sand-200 pt-5 text-[14px] small:mt-auto leading-[1.9] text-ink">
        <p>
          <strong className="font-semibold">還沒有帳號？</strong>
          註冊後可以隨時查看訂單進度，下次結帳不用重填收件資料。
        </p>
        <LocalizedClientLink
          href="/track-order"
          className={`mt-3 inline-block ${authLinkClass}`}
          data-testid="track-order-link"
        >
          沒有帳號，直接查詢訂單
        </LocalizedClientLink>
      </div>
    </div>
  )
}
