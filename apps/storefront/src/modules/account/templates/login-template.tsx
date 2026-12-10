"use client"

import Register from "@modules/account/components/register"
import Login from "@modules/account/components/login"

export enum LOGIN_VIEW {
  SIGN_IN = "sign-in",
  REGISTER = "register",
}

const LoginTemplate = () => {
  return (
    // 登入與註冊並排，桌面兩欄、手機堆疊
    <div className="mx-auto w-full max-w-[1040px] px-5 pt-[30px] pb-[80px] small:px-0 small:pt-[50px]">
      <div className="flex flex-col gap-10 small:flex-row small:gap-10">
        <div className="w-full border border-[#e6e6e6] p-[30px]">
          <Login />
        </div>
        <div className="w-full border border-[#e6e6e6] p-[30px]">
          <Register />
        </div>
      </div>
    </div>
  )
}

export default LoginTemplate
