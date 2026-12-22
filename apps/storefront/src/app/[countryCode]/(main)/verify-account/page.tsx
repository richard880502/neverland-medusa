import { Metadata } from "next"
import { Suspense } from "react"

import VerifyAccount from "@modules/account/components/verify-account"
import AuthShell from "@modules/account/templates/auth-shell"

export const metadata: Metadata = {
  title: "Email 驗證",
  description: "驗證您的 Email 以完成註冊。",
}

export default function VerifyAccountPage() {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <p className="text-base-regular text-ui-fg-base">
            載入中...
          </p>
        }
      >
        <VerifyAccount />
      </Suspense>
    </AuthShell>
  )
}
