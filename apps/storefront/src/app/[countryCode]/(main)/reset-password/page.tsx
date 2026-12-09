import { Metadata } from "next"
import { Suspense } from "react"

import ResetPassword from "@modules/account/components/reset-password"

export const metadata: Metadata = {
  title: "設定新密碼",
  description: "設定您的新密碼。",
}

export default function ResetPasswordPage() {
  return (
    <div className="w-full flex justify-center px-8 py-12">
      <Suspense fallback={null}>
        <ResetPassword />
      </Suspense>
    </div>
  )
}
