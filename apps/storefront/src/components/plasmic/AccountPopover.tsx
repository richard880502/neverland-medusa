"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { useRouter } from "next/navigation"
import {
  login,
  getAccountSummary,
  signoutInPlace,
  type AccountSummary,
  type CustomerAuthState,
} from "@lib/data/customer"
import {
  ACCOUNT_CHANGED_EVENT,
  notifyAccountChanged,
} from "@lib/util/account-events"

export type AccountPopoverProps = {
  open: boolean
  onClose: () => void
  /**
   * 要不要鋪一層點了就關的背景、擋住後面的頁面。預設要。
   * 滑鼠滑過打開的時候不要（滑鼠移開就會關，不能擋住頁面）。
   */
  modal?: boolean
  /** 使用者點進視窗裡的東西（輸入框、按鈕、連結）時通知，頁首用來把視窗固定住 */
  onInteract?: () => void
  /** 把站內路徑加上國家代碼，例如 "/account" → "/tw/account" */
  link: (href: string) => string
}

/**
 * 會員摘要抓過之後多久內不用重抓（毫秒）。視窗滑過就會開，
 * 不設的話滑鼠每經過一次 ACCOUNT 就問後端一次。
 */
const ACCOUNT_SUMMARY_FRESH_MS = 30_000

/** 送出按鈕：用 useFormStatus 顯示 pending */
function SubmitButton() {
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      disabled={pending}
      className="h-12 w-full rounded-[12px] bg-[#111] text-[15px] text-white disabled:opacity-60"
    >
      {pending ? "登入中…" : "登入"}
    </button>
  )
}

// 登入成功就通知其他元件（我的最愛要重讀）。寫在送出表單的函式裡、不寫在 effect：
// 登入後頁首可能整個重新掛載，effect 會來不及執行。
async function loginAndNotify(
  currentState: CustomerAuthState,
  formData: FormData
): Promise<CustomerAuthState> {
  const result = await login(currentState, formData)
  if (result?.state === "success") {
    notifyAccountChanged("signed-in")
  }
  return result
}

export default function AccountPopover(props: AccountPopoverProps) {
  const { open, onClose, link, modal = true, onInteract } = props
  const router = useRouter()

  // undefined = 載入中、null = 未登入
  const [summary, setSummary] = useState<AccountSummary | null | undefined>(
    undefined
  )
  const [reloadKey, setReloadKey] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const [state, formAction] = useActionState(loginAndNotify, null)

  // 上次抓到會員摘要的時間，和當時的 reloadKey
  const loaded = useRef<{ at: number; key: number } | null>(null)

  // 別處登入、登出了：手上的摘要不能再用
  useEffect(() => {
    const invalidate = () => {
      loaded.current = null
    }
    window.addEventListener(ACCOUNT_CHANGED_EVENT, invalidate)
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, invalidate)
  }, [])

  // 開啟（或登入成功）時抓取會員摘要；剛抓過就沿用
  useEffect(() => {
    if (!open) return

    const last = loaded.current
    if (
      last &&
      last.key === reloadKey &&
      Date.now() - last.at < ACCOUNT_SUMMARY_FRESH_MS
    ) {
      return
    }

    let alive = true
    getAccountSummary()
      .then((s) => {
        if (alive) {
          setSummary(s)
          loaded.current = { at: Date.now(), key: reloadKey }
        }
      })
      .catch(() => {
        if (alive) setSummary(null)
      })

    return () => {
      alive = false
    }
  }, [open, reloadKey])

  // Escape 關閉
  useEffect(() => {
    if (!open) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)

    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, onClose])

  // 登入成功：重整頁首（購物車等）並切換成已登入視圖
  useEffect(() => {
    if (state?.state !== "success") return
    router.refresh()
    setReloadKey((k) => k + 1)
  }, [state, router])

  if (!open) return null

  const handleSignout = async () => {
    setSigningOut(true)
    try {
      await signoutInPlace()
      setSummary(null)
      notifyAccountChanged("signed-out")
      router.refresh()
    } finally {
      setSigningOut(false)
    }
  }

  const title = summary === null ? "登入或註冊" : "我的帳號"

  return (
    <>
      {/* 全螢幕透明背景：點擊外部關閉 */}
      {modal ? (
        <button
          type="button"
          aria-label="關閉"
          onClick={onClose}
          className="fixed inset-0 z-[50] cursor-default bg-black/40 small:bg-transparent"
        />
      ) : null}

      <div
        role="dialog"
        aria-modal={modal}
        aria-label="會員"
        onFocusCapture={onInteract}
        style={{ fontFamily: "Arial, sans-serif" }}
        className="fixed inset-x-0 bottom-0 z-[60] max-h-[85vh] overflow-y-auto rounded-t-[20px] bg-white p-6 text-left text-[#333] normal-case shadow-popover small:absolute small:inset-x-auto small:bottom-auto small:right-0 small:top-full small:mt-2 small:max-h-none small:w-[360px] small:overflow-visible small:rounded-popover"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[20px] font-bold">{title}</h2>
          <button
            type="button"
            aria-label="關閉"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f2f2f2] text-[16px]"
          >
            ✕
          </button>
        </div>

        {summary === undefined ? (
          <div className="flex min-h-[120px] items-center justify-center text-[14px] text-[#777]">
            載入中…
          </div>
        ) : summary === null ? (
          <>
            <form action={formAction} className="mt-4 flex flex-col gap-3">
              <div>
                <label htmlFor="popover-email" className="sr-only">
                  電子郵件
                </label>
                <input
                  id="popover-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="電子郵件"
                  className="h-12 w-full rounded-[12px] border border-[#ddd] px-4 text-[15px] focus:border-[#333] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="popover-password" className="sr-only">
                  密碼
                </label>
                <input
                  id="popover-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="密碼"
                  className="h-12 w-full rounded-[12px] border border-[#ddd] px-4 text-[15px] focus:border-[#333] focus:outline-none"
                />
              </div>

              {state?.state === "error" ? (
                <p className="text-[13px] text-[#d0021b]">
                  {state.error}
                </p>
              ) : null}

              {state?.state === "verification_required" ? (
                <p className="rounded-[12px] bg-[#f7f7f7] p-3 text-[13px] text-[#555]">
                  我們已寄驗證信到 {state.email}
                  ，請先點信中的連結完成驗證再登入。
                </p>
              ) : null}

              <SubmitButton />
            </form>

            <a
              href={link("/forgot-password")}
              onClick={onClose}
              className="mt-3 inline-block text-[13px] underline"
            >
              忘記密碼？
            </a>

            <div className="my-4 flex items-center gap-3 text-[13px] text-[#999]">
              <span className="h-px flex-1 bg-[#eee]" />
              <span>或</span>
              <span className="h-px flex-1 bg-[#eee]" />
            </div>

            <a
              href={link("/account?mode=register")}
              onClick={onClose}
              className="flex h-12 w-full items-center justify-center rounded-[12px] border border-[#ddd] text-[15px] hover:bg-[#f7f7f7]"
            >
              建立新帳號
            </a>
          </>
        ) : (
          <>
            <div className="mt-4">
              <p className="text-[16px] font-bold">
                您好，{summary.name || "會員"}
              </p>
              <p className="mt-1 text-[13px] text-[#777]">{summary.email}</p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <a
                href={link("/account/orders")}
                onClick={onClose}
                className="flex h-14 items-center justify-center gap-2 rounded-[14px] border border-[#ddd] text-[15px] hover:bg-[#f7f7f7]"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
                  <path d="M3 8l9 5 9-5" />
                  <path d="M12 13v8" />
                </svg>
                訂單紀錄
              </a>

              <a
                href={link("/account/profile")}
                onClick={onClose}
                className="flex h-14 items-center justify-center gap-2 rounded-[14px] border border-[#ddd] text-[15px] hover:bg-[#f7f7f7]"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="10" r="3" />
                  <path d="M6.5 19a6 6 0 0 1 11 0" />
                </svg>
                個人資料
              </a>

              <a
                href={link("/account/wishlist")}
                onClick={onClose}
                data-testid="popover-wishlist-link"
                className="col-span-2 flex h-14 items-center justify-center gap-2 rounded-[14px] border border-[#ddd] text-[15px] hover:bg-[#f7f7f7]"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                我的最愛
              </a>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <a
                href={link("/account")}
                onClick={onClose}
                className="text-[13px] text-[#777] hover:underline"
              >
                帳號總覽
              </a>
              <button
                type="button"
                onClick={handleSignout}
                disabled={signingOut}
                className="text-[13px] text-[#777] hover:underline disabled:opacity-60"
              >
                {signingOut ? "登出中…" : "登出"}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
