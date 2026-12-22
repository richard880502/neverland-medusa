import { Metadata } from "next"

import ForgotPassword from "@modules/account/components/forgot-password"
import AuthShell from "@modules/account/templates/auth-shell"

export const metadata: Metadata = {
  title: "忘記密碼",
  description: "透過電子郵件重設您的密碼。",
}

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <ForgotPassword />
    </AuthShell>
  )
}
