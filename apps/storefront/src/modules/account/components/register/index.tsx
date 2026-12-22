"use client"

import { useActionState } from "react"
import { signup } from "@lib/data/customer"
import { MIN_PASSWORD_LENGTH } from "@lib/util/auth-error"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import {
  AuthField,
  PasswordField,
  authButtonClass,
  authNoticeClass,
} from "@modules/account/components/auth-field"

export default function Register() {
  const [message, formAction] = useActionState(signup, null)

  return (
    <div className="w-full" data-testid="register-page">
      {message?.state === "verification_required" && (
        <div
          className={authNoticeClass}
          data-testid="register-verification-message"
        >
          我們已將驗證連結寄到 <strong>{message.email}</strong>
          ，請到信箱完成驗證，再回來登入。
        </div>
      )}
      <form action={formAction} className="w-full">
        <div className="grid grid-cols-2 gap-x-3.5">
          <AuthField
            id="register-last_name"
            label="姓氏"
            name="last_name"
            required
            autoComplete="family-name"
            data-testid="last-name-input"
          />
          <AuthField
            id="register-first_name"
            label="名字"
            name="first_name"
            required
            autoComplete="given-name"
            data-testid="first-name-input"
          />
        </div>
        <AuthField
          id="register-email"
          label="Email"
          name="email"
          type="email"
          required
          autoComplete="email"
          data-testid="email-input"
        />
        <PasswordField
          id="register-password"
          label="密碼"
          name="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          autoComplete="new-password"
          hint={`至少 ${MIN_PASSWORD_LENGTH} 個字元`}
          data-testid="password-input"
        />
        <AuthField
          id="register-phone"
          label="手機"
          aside="選填"
          name="phone"
          type="tel"
          autoComplete="tel"
          data-testid="phone-input"
        />
        <ErrorMessage
          error={message?.state === "error" ? message.error : null}
          data-testid="register-error"
        />
        <SubmitButton className={authButtonClass} data-testid="register-button">
          註冊
        </SubmitButton>
        <p className="mt-3 text-[13px] leading-[1.7] text-sand-600">
          註冊代表你同意我們依照
          <LocalizedClientLink
            href="/privacy"
            className="underline"
          >
            隱私權政策
          </LocalizedClientLink>
          使用你的資料。
        </p>
      </form>
    </div>
  )
}
