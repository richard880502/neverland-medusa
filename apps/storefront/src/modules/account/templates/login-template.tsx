"use client"

import { useState } from "react"
import { clx } from "@modules/common/components/ui"
import Login from "@modules/account/components/login"
import Register from "@modules/account/components/register"

export type AuthMode = "login" | "register"

const TABS: { mode: AuthMode; label: string }[] = [
  { mode: "login", label: "登入" },
  { mode: "register", label: "註冊" },
]

export default function LoginTemplate({
  initialMode = "login",
}: {
  initialMode?: AuthMode
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode)

  // 撐滿外框的高度，分頁才會固定在最上面，不會跟著表單長短上下跳
  return (
    <div className="small:flex small:flex-1 small:flex-col">
      <h1 className="sr-only">會員登入與註冊</h1>
      <div
        role="tablist"
        aria-label="登入或註冊"
        className="mb-7 flex gap-7 border-b border-sand-200"
      >
        {TABS.map((tab) => (
          <button
            key={tab.mode}
            type="button"
            role="tab"
            id={`auth-tab-${tab.mode}`}
            aria-selected={mode === tab.mode}
            aria-controls="auth-panel"
            onClick={() => setMode(tab.mode)}
            data-testid={`${tab.mode}-tab`}
            className={clx(
              "-mb-px select-none border-b-2 pb-3 text-[18px] font-semibold transition-colors",
              mode === tab.mode
                ? "border-brand text-ink"
                : "border-transparent text-sand-600 hover:text-ink"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="auth-panel"
        aria-labelledby={`auth-tab-${mode}`}
        className="small:flex small:flex-1 small:flex-col"
      >
        {mode === "login" ? <Login /> : <Register />}
      </div>
    </div>
  )
}
