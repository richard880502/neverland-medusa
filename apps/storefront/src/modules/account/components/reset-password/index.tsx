"use client"

import { useFormState } from "react-dom"
import { useSearchParams } from "next/navigation"

import { resetPassword } from "@lib/data/customer"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import Input from "@modules/common/components/input"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

const ResetPassword = () => {
  const token = useSearchParams().get("token") ?? ""
  const [state, formAction] = useFormState(resetPassword, null)

  return (
    <div
      className="max-w-sm w-full flex flex-col items-center"
      data-testid="reset-password-page"
    >
      <h1 className="text-large-semi mb-6">設定新密碼</h1>

      {state?.state === "success" ? (
        <>
          <p
            className="text-center text-base-regular text-ui-fg-base mb-6"
            data-testid="reset-password-success"
          >
            密碼已更新，請使用新密碼登入。
          </p>
          <LocalizedClientLink href="/account" className="underline">
            前往登入
          </LocalizedClientLink>
        </>
      ) : !token ? (
        <>
          <p className="text-center text-base-regular text-ui-fg-base mb-6">
            重設密碼連結無效，請重新申請。
          </p>
          <LocalizedClientLink href="/forgot-password" className="underline">
            重新申請
          </LocalizedClientLink>
        </>
      ) : (
        <form className="w-full" action={formAction}>
          <input type="hidden" name="token" value={token} />
          <div className="flex flex-col w-full gap-y-2">
            <Input
              label="新密碼（至少 8 個字元）"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              data-testid="new-password-input"
            />
            <Input
              label="再次輸入新密碼"
              name="password_confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              data-testid="confirm-password-input"
            />
          </div>
          <ErrorMessage
            error={state?.state === "error" ? state.error : null}
            data-testid="reset-password-error"
          />
          <SubmitButton className="w-full mt-6" data-testid="reset-submit">
            更新密碼
          </SubmitButton>
        </form>
      )}
    </div>
  )
}

export default ResetPassword
