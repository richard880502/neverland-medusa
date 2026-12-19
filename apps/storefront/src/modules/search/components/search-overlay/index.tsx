"use client"

import { useEffect, useRef, useState } from "react"
import { useParams, usePathname } from "next/navigation"
import { closeSearch, registerSearchOverlay, useSearchOpen } from "./store"
import { useProductSearch } from "./use-product-search"
import SearchResults from "./search-results"

export default function SearchOverlay() {
  const params = useParams()
  const pathname = usePathname()
  const open = useSearchOpen()
  const [shown, setShown] = useState(false)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  const countryCode =
    typeof params?.countryCode === "string" ? params.countryCode : "tw"

  const { query, setQuery, searchNow, status, result } =
    useProductSearch(countryCode)

  useEffect(() => registerSearchOverlay(), [])

  useEffect(() => {
    closeSearch()
  }, [pathname])

  useEffect(() => {
    if (!open) {
      setShown(false)
      return
    }

    previouslyFocused.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    // 鎖住背景捲動，關閉後還原原本的樣式。
    const root = document.documentElement
    const previousOverflow = root.style.overflow
    root.style.overflow = "hidden"

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSearch()
    }

    window.addEventListener("keydown", onKeyDown)
    const frame = requestAnimationFrame(() => setShown(true))

    return () => {
      cancelAnimationFrame(frame)
      root.style.overflow = previousOverflow
      window.removeEventListener("keydown", onKeyDown)

      const previous = previouslyFocused.current
      if (previous?.isConnected) previous.focus()
      previouslyFocused.current = null
    }
  }, [open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[200]"
      role="dialog"
      aria-modal="true"
      aria-label="搜尋商品"
      data-testid="search-overlay"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="關閉搜尋"
        onClick={closeSearch}
        className={`absolute inset-0 h-full w-full cursor-default bg-black/30 backdrop-blur-sm transition duration-200 ease-out ${
          shown ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        className={`relative flex max-h-[100dvh] w-full flex-col bg-white shadow-[0_12px_40px_rgba(0,0,0,0.12)] transition duration-200 ease-out small:max-h-[85vh] ${
          shown
            ? "translate-y-0 opacity-100"
            : "-translate-y-2 opacity-0"
        }`}
      >
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            searchNow()
            event.currentTarget.querySelector("input")?.blur()
          }}
          className="mx-auto flex h-16 w-full max-w-[1040px] items-center gap-3 border-b border-[#eee] px-5 small:h-20"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0 text-[#666]"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          {/* autoFocus 在 iPhone Safari 的點擊內直接開啟鍵盤。 */}
          <input
            autoFocus
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜尋商品"
            aria-label="搜尋商品"
            data-testid="search-overlay-input"
            className="min-w-0 flex-1 bg-transparent text-[18px] text-ink outline-none placeholder:text-[#999] small:text-[22px]"
          />
          <button
            type="button"
            onClick={closeSearch}
            aria-label="關閉搜尋"
            data-testid="search-overlay-close"
            className="shrink-0 px-2 text-[20px] leading-none text-[#666] hover:text-ink"
          >
            ✕
          </button>
        </form>
        <div className="overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1040px] px-5 py-5">
            <SearchResults
              status={status}
              result={result}
              onNavigate={closeSearch}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
