import { Metadata } from "next"
import { Suspense } from "react"

import ResetPassword from "@modules/account/components/reset-password"
import AuthShell from "@modules/account/templates/auth-shell"

export const metadata: Metadata = {
  title: "設定新密碼",
  description: "設定您的新密碼。",
}

export default function ResetPasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={null}>
        <ResetPassword />
      </Suspense>
    </AuthShell>
  )
}
