"use client"

import { useEffect, useState } from "react"
import { Puck, type Data } from "@puckeditor/core"

import { puckConfig } from "@lib/puck/config"

const BACKEND_URL =
  process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""
const PAGE_SLUG = "home"
const ADMIN_TOKEN_KEY = "neverland-admin-token"

const DEFAULT_DATA: Data = {
  content: [
    {
      type: "Hero",
      props: {
        id: "hero-1",
        title: "NEVERLAND",
        subtitle: "",
        buttonLabel: "Shop Now",
        buttonHref: "/store",
      },
    },
    {
      type: "CategoryRail",
      props: { id: "rail-1", heading: "TOP", categoryHandle: "top" },
    },
  ],
  root: { props: {} },
}

/**
 * Drag-and-drop editor for the homepage marketing sections.
 *
 * Layouts persist to the backend (neverland_page_content, slug "home") via
 * /store (read) and /admin (write) routes - see
 * apps/backend/src/modules/neverland-page-content. The editor UI itself is
 * gated behind a Medusa admin login so only someone with backend admin
 * credentials can open or publish it; this reuses Medusa's own admin users
 * instead of a separate password system.
 */
export default function EditorPage() {
  const [token, setToken] = useState<string | null>(null)
  const [checkedStoredToken, setCheckedStoredToken] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loginError, setLoginError] = useState<string | null>(null)
  const [isLoggingIn, setIsLoggingIn] = useState(false)

  const [data, setData] = useState<Data | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    setToken(window.localStorage.getItem(ADMIN_TOKEN_KEY))
    setCheckedStoredToken(true)
  }, [])

  useEffect(() => {
    if (!token) {
      return
    }
    ;(async () => {
      try {
        const res = await fetch(
          `${BACKEND_URL}/store/page-content/${PAGE_SLUG}`,
          { headers: { "x-publishable-api-key": PUBLISHABLE_KEY } }
        )
        const json = await res.json()
        setData((json.data as Data) ?? DEFAULT_DATA)
      } catch {
        setData(DEFAULT_DATA)
      }
    })()
  }, [token])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoggingIn(true)
    setLoginError(null)
    try {
      const res = await fetch(`${BACKEND_URL}/auth/user/emailpass`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
      if (!res.ok) {
        setLoginError("帳號或密碼錯誤")
        return
      }
      const json = await res.json()
      window.localStorage.setItem(ADMIN_TOKEN_KEY, json.token)
      setToken(json.token)
    } catch {
      setLoginError("無法連線到後端，請稍後再試")
    } finally {
      setIsLoggingIn(false)
    }
  }

  const handlePublish = async (newData: Data) => {
    setSaveError(null)
    try {
      const res = await fetch(
        `${BACKEND_URL}/admin/page-content/${PAGE_SLUG}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ data: newData }),
        }
      )
      if (res.status === 401) {
        window.localStorage.removeItem(ADMIN_TOKEN_KEY)
        setToken(null)
        setSaveError("登入已過期，請重新登入後再發佈一次。")
        return
      }
      if (!res.ok) {
        setSaveError("發佈失敗，請稍後再試。")
        return
      }
      alert("已發佈")
    } catch {
      setSaveError("無法連線到後端，發佈失敗。")
    }
  }

  if (!checkedStoredToken) {
    return null
  }

  if (!token) {
    return (
      <div className="h-screen flex items-center justify-center bg-ink">
        <form
          onSubmit={handleLogin}
          className="bg-white p-8 flex flex-col gap-y-4 w-full max-w-sm"
        >
          <h1 className="text-xl font-semibold text-ink">後台登入</h1>
          <p className="text-small-regular text-ui-fg-subtle">
            請用 Medusa 後台管理員帳號登入才能編輯首頁版面。
          </p>
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="border border-ui-border-base px-4 h-11"
          />
          <input
            type="password"
            required
            placeholder="密碼"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="border border-ui-border-base px-4 h-11"
          />
          {loginError && (
            <p className="text-small-regular text-rose-500">{loginError}</p>
          )}
          <button
            type="submit"
            disabled={isLoggingIn}
            className="bg-ink text-white h-11 disabled:opacity-50"
          >
            {isLoggingIn ? "登入中..." : "登入"}
          </button>
        </form>
      </div>
    )
  }

  if (!data) {
    return null
  }

  return (
    <div className="h-screen">
      {saveError && (
        <div className="bg-rose-50 text-rose-600 text-small-regular px-4 py-2">
          {saveError}
        </div>
      )}
      <Puck config={puckConfig} data={data} onPublish={handlePublish} />
    </div>
  )
}
