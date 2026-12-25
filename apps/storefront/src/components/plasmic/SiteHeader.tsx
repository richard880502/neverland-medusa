"use client"

import { useEffect, useState } from "react"
import type { CSSProperties } from "react"
import { usePathname } from "next/navigation"
import CartDropdown from "@modules/layout/components/cart-dropdown"
import SearchTrigger from "@modules/search/components/search-trigger"
import AccountPopover from "./AccountPopover"
import { FULL_BLEED, inter, useCountryPrefix } from "./shared"
import { legacyImageUrl } from "@lib/util/legacy-image-url"
import { isPlainClick } from "@lib/util/is-plain-click"
import { OPEN_ACCOUNT_EVENT } from "@lib/util/account-events"
import { mediaUrl } from "@lib/util/media-url"

export type HeaderLink = { label: string; href: string }

export type HeaderMenuItem = {
  label: string
  /** 下拉選單裡 label 下方的第二行小字，例如「上衣」 */
  sublabel?: string
  href: string
  children?: HeaderMenuItem[]
}

/** 桌機右側 ACCOUNT、購物車、搜尋三個項目的順序 */
export type HeaderIcon = "account" | "cart" | "search"
export const ICON_ORDERS = [
  "account-cart-search",
  "account-search-cart",
  "cart-account-search",
  "cart-search-account",
  "search-account-cart",
  "search-cart-account",
] as const
export type IconOrder = (typeof ICON_ORDERS)[number]

export type SiteHeaderProps = {
  showAnnouncement?: boolean
  announcementText?: string
  announcementBackground?: string
  announcementTextColor?: string
  announcementFontSize?: number
  /** 保留給舊的 Plasmic 資料；公告改成靜態列後不再使用 */
  announcementSpeedSeconds?: number
  menu?: HeaderMenuItem[]
  /** 舊資料，只有 menu 是空陣列時才用 */
  navLinks?: HeaderLink[]
  navFontSize?: number
  logoImage?: string
  logoHeight?: number
  background?: string
  textColor?: string
  showBorder?: boolean
  /** 首頁以外的頁面（商品、分類、購物車…）：正式站是白底深色字 */
  innerBackground?: string
  innerTextColor?: string
  /** 首頁以外用的深色 Logo（白底黑字） */
  innerLogoImage?: string
  /** 首頁以外往下捲時 Logo 縮到的高度 */
  innerScrolledLogoHeight?: number
  /** 桌機右側 ACCOUNT／購物車／搜尋的順序；手機版不受影響 */
  iconOrder?: IconOrder
}

/** 白字透明底的 Logo，從正式站白底黑字的 cropped-Logo-1.jpg 轉出來 */
export const WHITE_LOGO =
  mediaUrl("neverland-logo-white-01M9EX6CEW37KK5WX8RK2Z98T8.png")

/**
 * 正式站把白底黑字的 JPG 用 CSS 遮罩挖成白字；那招要求圖片主機開跨網域讀取，
 * 我們的圖片主機沒開，所以改用預先轉好的白字 PNG。Plasmic 裡還存著舊 JPG
 * （正式站或 Medusa 的網址）時自動換成 WHITE_LOGO。
 */
function headerLogoUrl(url: string) {
  return /cropped-Logo-1[-.]/.test(url) ? WHITE_LOGO : legacyImageUrl(url)
}

/** 白底黑字的原始 Logo，首頁以外的白色頁首用 */
export const DARK_LOGO =
  mediaUrl("cropped-Logo-1-01M9ER0Q5HA6GT31Q71TAZTY4Y.jpg")

/**
 * 正式站只有首頁的頁首是深色漸層＋白字；其他頁是白底深色字，
 * 而且往下捲時整個頁首固定在上方、Logo 縮小。網址是 /tw 這種只有國家代碼的
 * 才算首頁；Plasmic Studio 的 /plasmic-host 也當首頁看。
 */
export function isInnerPage(pathname: string | null) {
  return /^\/[a-z]{2}\/./.test(pathname ?? "")
}

const DEFAULT_BG =
  "linear-gradient(rgba(0,0,0,0.62), rgba(0,0,0,0.28) 65%, rgba(0,0,0,0)), #ffffff"

export const DEFAULT_MENU: HeaderMenuItem[] = [
  { label: "SALE", href: "/categories/期間sale" },
  {
    label: "SHOP ALL",
    href: "/store",
    children: [
      { label: "TOPS", sublabel: "上衣", href: "/categories/top" },
      { label: "BOTTOMS", sublabel: "下身", href: "/categories/bottoms" },
      { label: "ACCESSORIES", href: "/categories/accessory" },
      { label: "OUTERWEAR", href: "/categories/outerwears" },
      { label: "OTHERS", href: "/categories/nl-others" },
    ],
  },
  {
    label: "NEVERLAND",
    href: "/categories/neverland",
    children: [
      { label: "NL – ALL", href: "/categories/neverland" },
      { label: "NL – TOPS", href: "/categories/nl-top" },
      { label: "NL – BOTTOMS", href: "/categories/nl-bottoms" },
      { label: "NL – OUTERWEAR", href: "/categories/nl-outerwears" },
      { label: "NL – ACCESSORIES", href: "/categories/nl-accessory" },
      { label: "NL – OTHERS", href: "/categories/nl-others" },
    ],
  },
  {
    label: "SELECT",
    href: "/categories/select",
    children: [
      {
        label: "Shao",
        href: "/categories/shao",
        children: [
          { label: "SHAO – ALL", href: "/categories/shao" },
          { label: "SHAO – BOTTOMS", href: "/categories/shao-bottoms" },
          { label: "SHAO – OUTERWEAR", href: "/categories/shao-outerwears" },
        ],
      },
    ],
  },
  { label: "CONTACT", href: "/contact" },
  { label: "ACCOUNT", href: "/account" },
]

/** 選單裡連到會員頁的項目改成打開浮動視窗（Plasmic 選單資料裡的 href 是 /account） */
function isAccountItem(item: HeaderMenuItem) {
  return item.href.replace(/\/+$/, "") === "/account" && !item.children?.length
}

const SearchIcon = ({ size = 16 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" strokeLinecap="round" />
  </svg>
)

const ChevronDown = () => (
  <svg
    width="10"
    height="10"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    style={{ marginLeft: 6 }}
    aria-hidden
  >
    <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const PANEL_WIDTH = 161
/** 下拉選單跟上層的間距；用 padding 墊出來，滑鼠經過時選單才不會關掉 */
const PANEL_GAP = { top: 8, side: 4 }

const ENTRY_STYLE: CSSProperties = {
  padding: "12px 15px",
  fontSize: 12,
  fontFamily: '"Open Sans", Arial, sans-serif',
  color: "#333",
  letterSpacing: "0.24px",
  lineHeight: 1.2,
  textTransform: "none",
}

// 下拉選單：第一層用 group、第二層用 group/sub（滑到項目或選單都保持開），
// 避免上層項目被 hover 時子選單也一起展開。可遞迴到任何深度。
function MenuPanel({
  items,
  level,
  link,
}: {
  items: HeaderMenuItem[]
  level: number
  link: (href: string) => string
}) {
  return (
    <div
      className={
        level === 0
          ? "absolute hidden group-hover:block group-focus-within:block"
          : "absolute hidden group-hover/sub:block group-focus-within/sub:block"
      }
      style={{
        zIndex: 50,
        top: level === 0 ? "100%" : 0,
        left: level === 0 ? 0 : "100%",
        paddingTop: level === 0 ? PANEL_GAP.top : 0,
        paddingLeft: level === 0 ? 0 : PANEL_GAP.side,
      }}
    >
      {/* 卡片外觀跟會員、購物車視窗共用（tailwind.config.js 的 popover） */}
      <ul
        className="rounded-popover bg-white shadow-popover"
        style={{ width: PANEL_WIDTH }}
      >
        {items.map((item, i) => {
          const kids = item.children ?? []
          return (
            <li
              key={i}
              className={kids.length > 0 ? "relative group/sub" : undefined}
            >
              <a
                href={link(item.href)}
                className={`block no-underline hover:bg-[#f7f7f7] ${
                  i === 0 ? "rounded-t-popover" : ""
                } ${i === items.length - 1 ? "rounded-b-popover" : ""}`}
                style={{
                  ...ENTRY_STYLE,
                  borderBottom:
                    i === items.length - 1 ? undefined : "1px solid #f1f1f1",
                }}
              >
                {item.label}
                {item.sublabel ? (
                  <span
                    className="block"
                    style={{ fontSize: 12, color: "#777", marginTop: 8 }}
                  >
                    {item.sublabel}
                  </span>
                ) : null}
              </a>
              {kids.length > 0 ? (
                <MenuPanel items={kids} level={level + 1} link={link} />
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// 手機選單樹：同一時間只展開一個項目， deeper 再往內缩排
function MobileMenuList({
  items,
  depth,
  link,
  openLabels,
  onToggle,
  onNavigate,
  onAccount,
}: {
  items: HeaderMenuItem[]
  depth: number
  link: (href: string) => string
  openLabels: string[]
  onToggle: (label: string) => void
  onNavigate: () => void
  onAccount: () => void
}) {
  return (
    <ul>
      {items.map((item, i) => {
        const kids = item.children ?? []
        const open = openLabels.includes(item.label)
        return (
          <li key={i} style={{ paddingLeft: depth * 16 }}>
            <div
              className="flex items-center justify-between"
              style={
                depth === 0 ? { borderBottom: "1px solid #eee" } : undefined
              }
            >
              <a
                href={link(item.href)}
                onClick={(e) => {
                  if (isAccountItem(item) && isPlainClick(e)) {
                    e.preventDefault()
                    onAccount()
                    return
                  }
                  onNavigate()
                }}
                className="block flex-1 uppercase"
                style={{
                  padding: depth === 0 ? "12px 0" : "10px 0",
                  fontSize: depth === 0 ? 14 : 13,
                  color: depth === 0 ? "#222" : "#555",
                }}
              >
                {item.label}
              </a>
              {kids.length > 0 ? (
                <button
                  type="button"
                  aria-label={item.label}
                  aria-expanded={open}
                  onClick={() => onToggle(item.label)}
                  className="px-2 py-2 text-[16px] leading-none"
                  style={{ color: "#555" }}
                >
                  {open ? "−" : "+"}
                </button>
              ) : null}
            </div>
            {kids.length > 0 && open ? (
              <MobileMenuList
                items={kids}
                depth={depth + 1}
                link={link}
                openLabels={openLabels}
                onToggle={onToggle}
                onNavigate={onNavigate}
                onAccount={onAccount}
              />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

export default function SiteHeader({
  showAnnouncement = true,
  announcementText = "購買 NEVERLAND 商品送吊飾",
  announcementBackground = "#4e3c2f",
  announcementTextColor = "#ffffff",
  announcementFontSize = 12,
  menu = DEFAULT_MENU,
  navLinks = [],
  navFontSize = 13,
  logoImage,
  logoHeight = 65,
  background = DEFAULT_BG,
  textColor = "#ffffff",
  showBorder = false,
  innerBackground = "#ffffff",
  innerTextColor = "#303030",
  innerLogoImage = DARK_LOGO,
  innerScrolledLogoHeight = 28,
  iconOrder = "account-cart-search",
}: SiteHeaderProps) {
  const link = useCountryPrefix()
  const inner = isInnerPage(usePathname())
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    if (!inner) {
      setScrolled(false)
      return
    }
    const onScroll = () => setScrolled(window.scrollY > 0)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [inner])

  const barBackground = inner ? innerBackground : background ?? DEFAULT_BG
  const barColor = inner ? innerTextColor : textColor
  const logoSrc = inner
    ? legacyImageUrl(innerLogoImage)
    : logoImage
    ? headerLogoUrl(logoImage)
    : undefined
  const logoH = inner && scrolled ? innerScrolledLogoHeight : logoHeight
  const [menuOpen, setMenuOpen] = useState(false)
  const [openLabels, setOpenLabels] = useState<string[]>([])
  // 會員浮動視窗：桌機掛在 ACCOUNT 項目下，手機從底部滑出（各自一個，避免手機版被隱藏的選單擋住）
  const [accountOpen, setAccountOpen] = useState<"desktop" | "mobile" | null>(
    null
  )
  const closeAccount = () => setAccountOpen(null)

  // 別的元件請頁首打開會員視窗（例如沒登入就按了愛心）。
  // 寬度跟 Tailwind 的 small 斷點一致：桌機掛在 ACCOUNT 下方，手機從底部滑出。
  useEffect(() => {
    const openAccount = () =>
      setAccountOpen(
        window.matchMedia("(min-width: 1024px)").matches ? "desktop" : "mobile"
      )
    window.addEventListener(OPEN_ACCOUNT_EVENT, openAccount)
    return () => window.removeEventListener(OPEN_ACCOUNT_EVENT, openAccount)
  }, [])

  // menu 是空陣列時退回舊的 navLinks
  const items: HeaderMenuItem[] =
    menu.length > 0
      ? menu
      : navLinks.map((l) => ({ label: l.label, href: l.href }))
  // 桌機的 ACCOUNT 從選單拿出來，跟購物車、搜尋一起依 iconOrder 排；
  // 文字仍用選單資料裡的 label。選單裡刪掉 ACCOUNT 就不顯示。
  const desktopItems = items.filter((item) => !isAccountItem(item))
  const accountItem = items.find(isAccountItem)
  const order = (
    ICON_ORDERS.includes(iconOrder) ? iconOrder : "account-cart-search"
  ).split("-") as HeaderIcon[]

  const closeMenu = () => {
    setMenuOpen(false)
    setOpenLabels([])
  }

  return (
    <div className={inter.className} style={FULL_BLEED}>
      {showAnnouncement && announcementText && (
        <div
          className="flex items-center justify-center text-center"
          style={{
            height: 31,
            background: announcementBackground,
            color: announcementTextColor,
            fontSize: announcementFontSize,
            fontFamily: '"Open Sans", Arial, sans-serif',
          }}
        >
          {announcementText}
        </div>
      )}
      <header
        className="relative"
        style={{
          ...FULL_BLEED,
          fontFamily: "Arial, sans-serif",
          height: 65,
          background: barBackground,
          color: barColor,
          borderBottom: showBorder ? "1px solid rgba(0,0,0,0.08)" : undefined,
          boxShadow:
            inner && scrolled ? "0 2px 6px rgba(0,0,0,0.08)" : undefined,
        }}
      >
        <div
          className="mx-auto flex h-full w-full items-center justify-between px-5 small:px-0"
          style={{ maxWidth: 1200 }}
        >
          <a
            href={link("/")}
            className="relative flex items-center hover:opacity-80"
            data-testid="nav-store-link"
          >
            {logoSrc ? (
              // 首頁是深色漸層，用白字透明底的 PNG（WHITE_LOGO）；其他頁白底用黑字原圖。
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoSrc}
                alt="Neverland"
                className="h-[40px] w-auto small:h-[var(--logo-h)] transition-[height] duration-200"
                style={{ "--logo-h": `${logoH}px` } as CSSProperties}
              />
            ) : (
              <span style={{ fontSize: 22, fontWeight: 900, color: "inherit" }}>
                NEVERLAND
              </span>
            )}
          </a>

          <div className="flex items-center">
            <ul className="hidden small:flex items-center">
              {desktopItems.map((item, i) => {
                const kids = item.children ?? []
                return (
                  <li key={i} className="group relative">
                    <a
                      href={link(item.href)}
                      className="flex items-center uppercase no-underline transition-opacity hover:opacity-70"
                      style={{
                        fontSize: navFontSize,
                        letterSpacing: "0.325px",
                        padding: "0 24px",
                        lineHeight: "48px",
                        color: "inherit",
                      }}
                    >
                      {item.label}
                      {kids.length > 0 ? <ChevronDown /> : null}
                    </a>
                    {kids.length > 0 ? (
                      <MenuPanel items={kids} level={0} link={link} />
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <div className="flex items-center small:ml-3">
              {order.map((icon) => {
                if (icon === "cart") {
                  return (
                    // self-stretch：跟選單列等高，購物車視窗才會跟會員視窗、下拉選單從同一條線往下開
                    <div
                      key="cart"
                      className="flex items-center self-stretch px-3"
                    >
                      <CartDropdown variant="icon" />
                    </div>
                  )
                }
                if (icon === "search") {
                  return (
                    <div
                      key="search"
                      className="flex items-center px-2 small:px-3"
                    >
                      <SearchTrigger
                        aria-label="搜尋"
                        data-testid="nav-search-button"
                        className="flex items-center hover:opacity-70"
                      >
                        <SearchIcon size={16} />
                      </SearchTrigger>
                    </div>
                  )
                }
                if (!accountItem) return null
                return (
                  <div
                    key="account"
                    className="relative hidden small:flex items-center"
                  >
                    <a
                      href={link(accountItem.href)}
                      onClick={(e) => {
                        if (!isPlainClick(e)) return
                        e.preventDefault()
                        setAccountOpen((v) =>
                          v === "desktop" ? null : "desktop"
                        )
                      }}
                      aria-haspopup="dialog"
                      aria-expanded={accountOpen === "desktop"}
                      data-testid="nav-account-button"
                      className="flex items-center uppercase no-underline transition-opacity hover:opacity-70"
                      style={{
                        fontSize: navFontSize,
                        letterSpacing: "0.325px",
                        padding: "0 12px",
                        lineHeight: "48px",
                        color: "inherit",
                      }}
                    >
                      {accountItem.label}
                    </a>
                    <AccountPopover
                      open={accountOpen === "desktop"}
                      onClose={closeAccount}
                      link={link}
                    />
                  </div>
                )
              })}
            </div>
            <button
              type="button"
              aria-label="選單"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="small:hidden ml-1 leading-none"
              style={{ fontSize: 22, color: "inherit" }}
            >
              {menuOpen ? "✕" : "☰"}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div
            className="small:hidden absolute inset-x-0 top-full z-50 shadow-lg"
            style={{
              background: "#fff",
              color: "#222",
              padding: "8px 20px 16px",
            }}
          >
            <MobileMenuList
              items={items}
              depth={0}
              link={link}
              openLabels={openLabels}
              onToggle={(label) =>
                setOpenLabels((cur) =>
                  cur.includes(label)
                    ? cur.filter((l) => l !== label)
                    : [...cur, label]
                )
              }
              onNavigate={closeMenu}
              onAccount={() => {
                closeMenu()
                setAccountOpen("mobile")
              }}
            />
            <SearchTrigger
              onClick={closeMenu}
              className="block uppercase"
              style={{ padding: "12px 0", fontSize: 14, color: "#222" }}
            >
              搜尋
            </SearchTrigger>
          </div>
        )}
      </header>
      <div className="small:hidden">
        <AccountPopover
          open={accountOpen === "mobile"}
          onClose={closeAccount}
          link={link}
        />
      </div>
    </div>
  )
}
