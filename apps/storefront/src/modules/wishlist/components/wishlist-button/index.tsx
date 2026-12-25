"use client"

import { useEffect, useState, type MouseEvent } from "react"
import { createPortal } from "react-dom"

import {
  toggleWishlist,
  useIsInWishlist,
  type WishlistToggleOutcome,
} from "@lib/hooks/use-wishlist"
import type { TrackItem } from "@lib/tracking/events"
import { clx } from "@modules/common/components/ui"

/** 提示訊息顯示多久（毫秒） */
const NOTICE_MS = 4000

const MESSAGES: Partial<Record<WishlistToggleOutcome, string>> = {
  limit_reached: "我的最愛已滿，請先移除幾件再收藏。",
  failed: "暫時無法更新我的最愛，請稍後再試。",
}

const BUTTON_CLASS = {
  card: "flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#111] shadow-[0_1px_4px_rgba(0,0,0,0.15)] transition-transform hover:scale-110",
  page: "flex h-10 w-10 items-center justify-center rounded-full border border-[#ddd] bg-white text-[#111] transition-colors hover:bg-[#f7f7f7]",
} as const

const ICON_SIZE = { card: 18, page: 20 } as const

export type WishlistButtonProps = {
  productId: string
  /** card：疊在商品卡圖片上；page：商品頁標題旁 */
  variant?: "card" | "page"
  /** 有給的話，新增成功時送出追蹤事件 */
  trackItem?: TrackItem
  className?: string
}

export default function WishlistButton({
  productId,
  variant = "card",
  trackItem,
  className,
}: WishlistButtonProps) {
  const saved = useIsInWishlist(productId)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const label = saved ? "從我的最愛移除" : "加入我的最愛"

  useEffect(() => {
    if (notice === null) {
      return
    }
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (busy) {
      return
    }
    setBusy(true)
    const outcome = await toggleWishlist(productId, trackItem)
    setBusy(false)
    setNotice(MESSAGES[outcome] ?? null)
  }

  return (
    <>
      <button
        type="button"
        aria-pressed={saved}
        aria-busy={busy}
        aria-label={label}
        title={label}
        data-testid="wishlist-button"
        data-saved={saved ? "true" : "false"}
        onClick={handleClick}
        className={clx(BUTTON_CLASS[variant], className)}
      >
        <svg
          width={ICON_SIZE[variant]}
          height={ICON_SIZE[variant]}
          viewBox="0 0 24 24"
          fill={saved ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      </button>
      {notice !== null &&
        // 商品卡可能在有 transform 的輪播裡，fixed 會被困在裡面，所以掛到 body
        createPortal(
          <div
            role="status"
            data-testid="wishlist-notice"
            className="fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-popover bg-[#111] px-4 py-3 text-[13px] text-white shadow-popover"
          >
            {notice}
          </div>,
          document.body
        )}
    </>
  )
}
