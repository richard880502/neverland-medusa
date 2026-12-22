"use client"

import { useState, useTransition } from "react"
import { useSearchParams } from "next/navigation"
import { confirmEmailVerification } from "@lib/data/customer"
import {
  AuthHeading,
  authButtonClass,
  authLinkClass,
} from "@modules/account/components/auth-field"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Button } from "@modules/common/components/ui"

type VerificationState = "idle" | "success" | "error"

// The backend email link carries `?code=`. Older links used `?token=`.
//
// Confirmation happens on an explicit button click, never on page load: mail
// scanners prefetch links and would otherwise burn the one-time code before the
// customer sees it.
export default function VerifyAccount() {
  const searchParams = useSearchParams()
  const code = searchParams.get("code") ?? searchParams.get("token")
  const [state, setState] = useState<VerificationState>(
    code ? "idle" : "error"
  )
  const [pending, startTransition] = useTransition()

  const confirm = () => {
    if (!code) {
      setState("error")
      return
    }

    startTransition(async () => {
      const { success } = await confirmEmailVerification(code)
      setState(success ? "success" : "error")
    })
  }

  return (
    <div className="w-full" data-testid="verify-account-page">
      {state === "idle" && (
        <>
          <AuthHeading title="Email 驗證">
            請按下面的按鈕完成驗證。
          </AuthHeading>
          <Button
            variant="primary"
            onClick={confirm}
            isLoading={pending}
            className={authButtonClass}
            data-testid="verify-confirm-button"
          >
            確認驗證我的 Email
          </Button>
        </>
      )}

      {state === "success" && (
        <>
          <AuthHeading title="驗證成功">現在可以登入你的帳號了。</AuthHeading>
          <LocalizedClientLink href="/account" className={authLinkClass}>
            前往登入
          </LocalizedClientLink>
        </>
      )}

      {state === "error" && (
        <>
          <AuthHeading title="驗證連結無效">
            連結無效或已過期。請重新登入，我們會再寄一封驗證信給你。
          </AuthHeading>
          <LocalizedClientLink href="/account" className={authLinkClass}>
            前往登入
          </LocalizedClientLink>
        </>
      )}
    </div>
  )
}
