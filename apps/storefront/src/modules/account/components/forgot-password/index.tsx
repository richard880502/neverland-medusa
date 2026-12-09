"use client"

import { useFormState } from "react-dom"

import { requestPasswordReset } from "@lib/data/customer"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import Input from "@modules/common/components/input"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

const ForgotPassword = () => {
  const [state, formAction] = useFormState(requestPasswordReset, null)

  return (
    <div
      className="max-w-sm w-full flex flex-col items-center"
      data-testid="forgot-password-page"
    >
      <h1 className="text-large-semi mb-6">忘記密碼</h1>
      <p className="text-center text-base-regular text-ui-fg-base mb-8">
        忘記您的密碼嗎？請輸入註冊時使用的電子郵件，您將會在電子郵件信箱中收到重設密碼的連結。
      </p>
      {state?.state === "sent" ? (
        <div
          className="w-full text-center text-base-regular text-ui-fg-base bg-ui-bg-subtle border border-ui-border-base rounded-rounded p-4"
          data-testid="forgot-password-sent"
        >
          若該 Email 已註冊，重設密碼信將寄出，請至信箱查收。
        </div>
      ) : (
        <form className="w-full" action={formAction}>
          <Input
            label="電子郵件"
            name="email"
            type="email"
            autoComplete="email"
            required
            data-testid="forgot-email-input"
          />
          <ErrorMessage
            error={state?.state === "error" ? state.error : null}
            data-testid="forgot-password-error"
          />
          <SubmitButton className="w-full mt-6" data-testid="forgot-submit">
            重設密碼
          </SubmitButton>
        </form>
      )}
      <span className="text-center text-ui-fg-base text-small-regular mt-6">
        <LocalizedClientLink href="/account" className="underline">
          返回登入
        </LocalizedClientLink>
      </span>
    </div>
  )
}

export default ForgotPassword
