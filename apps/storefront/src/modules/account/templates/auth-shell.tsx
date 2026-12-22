/** 登入、註冊、忘記密碼、重設密碼、Email 驗證共用的外框：桌機左照片右表單，手機照片在上面 */
import type { ReactNode } from "react"
import AuthPhoto from "@modules/account/components/auth-photo"

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1160px] px-5 pb-16 pt-5 small:pb-[88px] small:pt-12">
      <div className="small:grid small:grid-cols-2 small:overflow-hidden small:rounded-rounded small:bg-sand-50">
        <AuthPhoto />
        <div className="flex flex-col justify-center pt-7 small:px-[72px] small:py-14">
          {children}
        </div>
      </div>
    </div>
  )
}
