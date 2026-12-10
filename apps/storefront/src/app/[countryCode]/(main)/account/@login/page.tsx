import { Metadata } from "next"

import LoginTemplate from "@modules/account/templates/login-template"

export const metadata: Metadata = {
  title: "我的帳號 - Neverland",
  description: "Sign in to your Neverland account.",
}

export default function Login() {
  return <LoginTemplate />
}
