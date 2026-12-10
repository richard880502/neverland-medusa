"use client"

import { useFormState } from "react-dom"
import { LOGIN_VIEW } from "@modules/account/templates/login-template"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { signup } from "@lib/data/customer"

type Props = {
  // 保留舊呼叫端傳入的 prop，不再使用
  setCurrentView?: (view: LOGIN_VIEW) => void
}

// 欄位間距改由外層 wrapper 控制，避免 label 與 input 為同層兄弟節點時被 globals.css 的浮動標籤規則縮小
const inputClass =
  "h-10 w-full rounded-none border border-[#e6e6e6] bg-white px-3 text-[14px] text-[#202020] focus:outline-none"
const labelClass = "mb-1.5 block text-[13px] font-semibold text-[#333]"

const Register = (_props: Props) => {
  const [message, formAction] = useFormState(signup, null)

  return (
    <div className="w-full" data-testid="register-page">
      <h2
        className="mb-5 text-[20px] font-semibold text-[#333]"
        style={{ fontFamily: "Arial, sans-serif" }}
      >
        註冊
      </h2>
      {message?.state === "verification_required" && (
        <div
          className="w-full mb-4 border border-[#e6e6e6] p-3 text-[13px] text-[#202020]"
          data-testid="register-verification-message"
        >
          我們已將驗證連結傳送至
          <strong>{message.email}</strong>
          。請檢查你的收件匣以驗證電子郵件，然後登入。
        </div>
      )}
      <form className="w-full flex flex-col" action={formAction}>
        {/* 每個 label 與其 input 各自包一層 div，避免同頁其他表單造成 id 重複與標籤被縮小 */}
        <div className="mb-4">
          <label htmlFor="register-first_name" className={labelClass}>
            名字<span className="text-[#d0021b]">*</span>
          </label>
          <input
            id="register-first_name"
            name="first_name"
            required
            autoComplete="given-name"
            data-testid="first-name-input"
            className={inputClass}
          />
        </div>
        <div className="mb-4">
          <label htmlFor="register-last_name" className={labelClass}>
            姓氏<span className="text-[#d0021b]">*</span>
          </label>
          <input
            id="register-last_name"
            name="last_name"
            required
            autoComplete="family-name"
            data-testid="last-name-input"
            className={inputClass}
          />
        </div>
        <div className="mb-4">
          <label htmlFor="register-email" className={labelClass}>
            電子郵件地址<span className="text-[#d0021b]">*</span>
          </label>
          <input
            id="register-email"
            name="email"
            required
            type="email"
            autoComplete="email"
            data-testid="email-input"
            className={inputClass}
          />
        </div>
        <div className="mb-4">
          <label htmlFor="register-phone" className={labelClass}>
            手機
          </label>
          <input
            id="register-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            data-testid="phone-input"
            className={inputClass}
          />
        </div>
        <div className="mb-4">
          <label htmlFor="register-password" className={labelClass}>
            密碼<span className="text-[#d0021b]">*</span>
          </label>
          <input
            id="register-password"
            name="password"
            required
            type="password"
            autoComplete="new-password"
            data-testid="password-input"
            className={inputClass}
          />
        </div>
        <ErrorMessage
          error={message?.state === "error" ? message.error : null}
          data-testid="register-error"
        />
        <span className="mt-4 block text-[12px] text-[#777]">
          我們會使用你的個人資料來支援你在本網站中的使用體驗、管理你的帳號存取權，以及用於
          <LocalizedClientLink
            href="/content/privacy-policy"
            className="underline"
          >
            隱私權政策
          </LocalizedClientLink>
          中說明的其他用途。
        </span>
        <SubmitButton
          data-testid="register-button"
          className="mt-2 inline-flex h-[43px] w-auto items-center justify-center rounded-rounded bg-[#53565a] px-5 text-[12px] font-semibold text-white hover:bg-[#333] disabled:bg-[#aaaaaa]"
        >
          註冊
        </SubmitButton>
      </form>
    </div>
  )
}

export default Register
