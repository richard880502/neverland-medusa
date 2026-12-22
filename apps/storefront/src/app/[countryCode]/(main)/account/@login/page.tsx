import { Metadata } from "next"

import AuthShell from "@modules/account/templates/auth-shell"
import LoginTemplate from "@modules/account/templates/login-template"

export const metadata: Metadata = {
  title: "我的帳號 - Neverland",
  description: "登入或註冊 Neverland 會員。",
}

type Props = { searchParams: Promise<{ mode?: string }> }

/** 網址帶 ?mode=register 時直接打開註冊 */
export default async function Login({ searchParams }: Props) {
  const { mode } = await searchParams

  return (
    <AuthShell>
      <LoginTemplate initialMode={mode === "register" ? "register" : "login"} />
    </AuthShell>
  )
}
