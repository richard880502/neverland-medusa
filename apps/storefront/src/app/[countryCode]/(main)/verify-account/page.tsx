import { Metadata } from "next"
import { Suspense } from "react"

import VerifyAccount from "@modules/account/components/verify-account"

export const metadata: Metadata = {
  title: "Email 驗證",
  description: "驗證您的 Email 以完成註冊。",
}

export default function VerifyAccountPage() {
  return (
    <div className="w-full flex justify-center px-8 py-12">
      <Suspense
        fallback={
          <p className="text-base-regular text-ui-fg-base">
            載入中...
          </p>
        }
      >
        <VerifyAccount />
      </Suspense>
    </div>
  )
}
