import { login } from "@lib/data/customer"
import { LOGIN_VIEW } from "@modules/account/templates/login-template"
import ErrorMessage from "@modules/checkout/components/error-message"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { useFormState } from "react-dom"

type Props = {
  // 保留舊呼叫端傳入的 prop，不再使用
  setCurrentView?: (view: LOGIN_VIEW) => void
}

const inputClass =
  "mb-4 h-10 w-full rounded-none border border-[#e6e6e6] bg-white px-3 text-[14px] text-[#202020] focus:outline-none"
const labelClass = "mb-1.5 block text-[13px] font-semibold text-[#333]"

const Login = (_props: Props) => {
  const [message, formAction] = useFormState(login, null)

  return (
    <div className="w-full" data-testid="login-page">
      <h2
        className="mb-5 text-[20px] font-semibold text-[#333]"
        style={{ fontFamily: "Arial, sans-serif" }}
      >
        登入
      </h2>
      {message?.state === "verification_required" && (
        <div
          className="w-full mb-4 border border-[#e6e6e6] p-3 text-[13px] text-[#202020]"
          data-testid="login-verification-message"
        >
          我們已將驗證連結傳送至
          <strong>{message.email}</strong>
          。請驗證你的電子郵件，然後登入。
        </div>
      )}
      <form className="w-full" action={formAction}>
        <label htmlFor="email" className={labelClass}>
          電子郵件地址<span className="text-[#d0021b]">*</span>
        </label>
        <input
          id="email"
          name="email"
          type="email"
          title="請輸入有效的電子郵件地址。"
          autoComplete="email"
          required
          data-testid="email-input"
          className={inputClass}
        />
        <label htmlFor="password" className={labelClass}>
          密碼<span className="text-[#d0021b]">*</span>
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          data-testid="password-input"
          className={inputClass}
        />
        <ErrorMessage
          error={message?.state === "error" ? message.error : null}
          data-testid="login-error-message"
        />
        <SubmitButton
          data-testid="sign-in-button"
          className="mt-2 inline-flex h-[43px] w-auto items-center justify-center rounded-none bg-[#53565a] px-5 text-[12px] font-semibold text-white hover:bg-[#333] disabled:bg-[#aaaaaa]"
        >
          登入
        </SubmitButton>
      </form>
      <div className="mt-4">
        <LocalizedClientLink
          href="/forgot-password"
          className="text-[13px] text-[#202020] underline"
          data-testid="forgot-password-link"
        >
          忘記密碼？
        </LocalizedClientLink>
      </div>
    </div>
  )
}

export default Login
