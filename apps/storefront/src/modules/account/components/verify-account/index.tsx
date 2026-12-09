"use client"

import { useState, useTransition } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@modules/common/components/ui"
import { confirmEmailVerification } from "@lib/data/customer"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

type VerificationState = "idle" | "success" | "error"

// The backend email link carries `?code=`. Older links used `?token=`.
//
// Confirmation happens on an explicit button click, never on page load: mail
// scanners prefetch links and would otherwise burn the one-time code before the
// customer sees it.
const VerifyAccount = () => {
  const searchParams = useSearchParams()
  const code = searchParams.get("code") ?? searchParams.get("token")
  const [state, setState] = useState<VerificationState>(code ? "idle" : "error")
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
    <div
      className="max-w-sm w-full flex flex-col items-center text-center gap-y-4"
      data-testid="verify-account-page"
    >
      <h1 className="text-large-semi">Email 驗證</h1>

      {state === "idle" && (
        <>
          <p className="text-base-regular text-ui-fg-base">
            請按下方按鈕完成 Email 驗證。
          </p>
          <Button
            variant="primary"
            onClick={confirm}
            isLoading={pending}
            data-testid="verify-confirm-button"
          >
            確認驗證我的 Email
          </Button>
        </>
      )}

      {state === "success" && (
        <>
          <p className="text-base-regular text-ui-fg-base">
            Email 驗證成功！請登入您的帳號。
          </p>
          <LocalizedClientLink href="/account">
            <Button variant="primary">前往登入</Button>
          </LocalizedClientLink>
        </>
      )}

      {state === "error" && (
        <>
          <p className="text-base-regular text-ui-fg-base">
            驗證連結無效或已過期，請重新登入後重新寄送驗證信。
          </p>
          <LocalizedClientLink href="/account">
            <Button variant="secondary">前往登入</Button>
          </LocalizedClientLink>
        </>
      )}
    </div>
  )
}

export default VerifyAccount
