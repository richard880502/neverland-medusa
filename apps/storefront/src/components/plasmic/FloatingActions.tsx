"use client"

import { countCartItems, useBrowserCart } from "@lib/hooks/use-browser-cart"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState, type CSSProperties, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { useCountryPrefix } from "./shared"

// 可調的數字集中在這裡。
/** 按鈕直徑（px） */
const BUTTON_SIZE = 52
/** 往下捲超過這個距離（px）才出現「回到頂端」 */
const BACK_TO_TOP_AFTER = 400
/** 訪客按 ✕ 收起後，這次瀏覽期間（同一分頁）都維持收起 */
const COLLAPSED_KEY = "neverland:floating-actions-collapsed"

const BEIGE = "#e8e0d5"
const DARK = "#1f1f1f"
const LINE_GREEN = "#06c755"
const IG_GRADIENT =
  "radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%)"

export type FloatingActionsProps = {
  /** 有填才顯示 Instagram 按鈕 */
  instagramUrl?: string
  /** 有填才顯示 LINE 按鈕 */
  lineUrl?: string
  showCart?: boolean
  showBackToTop?: boolean
  /** 顯示 ✕，讓訪客把整組按鈕收起來 */
  allowCollapse?: boolean
}

/**
 * 全站右下角的浮動按鈕（Instagram、LINE、購物車、回到頂端）。
 * 在 Plasmic 裡放進頁首（Header）元件就會出現在每一頁；網址留空的按鈕不顯示。
 * 用 portal 掛到 body，避免被頁首外框（sticky）影響定位。
 */
export default function FloatingActions({
  instagramUrl = "",
  lineUrl = "",
  showCart = true,
  showBackToTop = true,
  allowCollapse = true,
}: FloatingActionsProps) {
  const [mounted, setMounted] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [scrolledDown, setScrolledDown] = useState(false)
  const pathname = usePathname() ?? ""
  const link = useCountryPrefix()
  const { cart } = useBrowserCart(showCart)

  useEffect(() => {
    setMounted(true)
    setCollapsed(allowCollapse && sessionStorage.getItem(COLLAPSED_KEY) === "1")
  }, [allowCollapse])

  useEffect(() => {
    if (!showBackToTop) {
      return
    }
    const onScroll = () => setScrolledDown(window.scrollY > BACK_TO_TOP_AFTER)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [showBackToTop])

  const setCollapsedAndRemember = (value: boolean) => {
    setCollapsed(value)
    sessionStorage.setItem(COLLAPSED_KEY, value ? "1" : "0")
  }

  if (!mounted) {
    return null
  }

  const ig = instagramUrl.trim()
  const line = lineUrl.trim()
  const hasAny = Boolean(ig || line || showCart || (showBackToTop && scrolledDown))
  if (!hasAny) {
    return null
  }

  // 商品頁的手機版底部有固定的「加入購物車」列（約 160px 高），按鈕要往上讓開。
  const onProductPage = /\/products\//.test(pathname)
  const position = onProductPage ? "bottom-44 lg:bottom-6" : "bottom-6"

  return createPortal(
    <div
      className={`fixed right-4 ${position} z-40 flex flex-col items-center gap-3`}
      aria-label="快速連結"
    >
      {collapsed ? (
        <CircleButton
          label="展開快速連結"
          background={BEIGE}
          color={DARK}
          onClick={() => setCollapsedAndRemember(false)}
        >
          <PlusIcon />
        </CircleButton>
      ) : (
        <>
          {ig && (
            <CircleLink href={ig} label="Instagram" background={IG_GRADIENT} color="#fff" external>
              <InstagramIcon />
            </CircleLink>
          )}
          {line && (
            <CircleLink href={line} label="LINE" background={LINE_GREEN} color="#fff" external>
              <LineIcon />
            </CircleLink>
          )}
          {showCart && (
            <CircleLink href={link("/cart")} label="購物車" background={BEIGE} color={DARK}>
              <CartIcon />
              <span
                className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-black text-white text-xs leading-[22px] text-center"
                aria-label={`購物車有 ${countCartItems(cart)} 件商品`}
              >
                {countCartItems(cart)}
              </span>
            </CircleLink>
          )}
          {showBackToTop && scrolledDown && (
            <CircleButton
              label="回到頂端"
              background={BEIGE}
              color={DARK}
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            >
              <ChevronUpIcon />
            </CircleButton>
          )}
          {allowCollapse && (
            <button
              type="button"
              onClick={() => setCollapsedAndRemember(true)}
              aria-label="收起快速連結"
              className="flex items-center justify-center w-7 h-7 rounded-full bg-white/90 text-gray-700 shadow"
            >
              <CloseIcon />
            </button>
          )}
        </>
      )}
    </div>,
    document.body
  )
}

const circleStyle = (background: string, color: string): CSSProperties => ({
  width: BUTTON_SIZE,
  height: BUTTON_SIZE,
  background,
  color,
})
const CIRCLE_CLASS =
  "relative flex items-center justify-center rounded-full shadow-md transition-transform hover:scale-105"

function CircleLink({
  href,
  label,
  background,
  color,
  external,
  children,
}: {
  href: string
  label: string
  background: string
  color: string
  external?: boolean
  children: ReactNode
}) {
  const common = {
    "aria-label": label,
    title: label,
    className: CIRCLE_CLASS,
    style: circleStyle(background, color),
  }
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" {...common}>
      {children}
    </a>
  ) : (
    <Link href={href} {...common}>
      {children}
    </Link>
  )
}

function CircleButton({
  label,
  background,
  color,
  onClick,
  children,
}: {
  label: string
  background: string
  color: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={CIRCLE_CLASS}
      style={circleStyle(background, color)}
    >
      {children}
    </button>
  )
}

const InstagramIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
)

const LineIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden>
    <path
      fill="currentColor"
      d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5s5.9-3.5 8.1-6C21.4 14.3 22 12.7 22 11c0-4.4-4.5-8-10-8Z"
    />
    <text
      x="12"
      y="13"
      textAnchor="middle"
      fontSize="6"
      fontWeight="700"
      fontFamily="Arial, sans-serif"
      fill={LINE_GREEN}
    >
      LINE
    </text>
  </svg>
)

const CartIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 4h2l2.4 11h10.2L20 7H6.2" />
    <circle cx="9" cy="19.5" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="17" cy="19.5" r="1.5" fill="currentColor" stroke="none" />
  </svg>
)

const ChevronUpIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m6 15 6-6 6 6" />
  </svg>
)

const PlusIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
)

const CloseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
)
