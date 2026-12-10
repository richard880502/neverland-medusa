"use client"

import { useState } from "react"
import CartDropdown from "@modules/layout/components/cart-dropdown"
import { AnnouncementBar } from "./sections"
import { FULL_BLEED, INK, inter, useCountryPrefix } from "./shared"
import { legacyImageUrl } from "@lib/util/legacy-image-url"

export type HeaderLink = { label: string; href: string }

export type SiteHeaderProps = {
  showAnnouncement?: boolean
  announcementText?: string
  announcementBackground?: string
  announcementTextColor?: string
  announcementFontSize?: number
  announcementSpeedSeconds?: number
  navLinks?: HeaderLink[]
  navFontSize?: number
  logoImage?: string
  logoHeight?: number
  background?: string
  textColor?: string
  showBorder?: boolean
}

const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" strokeLinecap="round" />
  </svg>
)

const AccountIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" strokeLinecap="round" />
  </svg>
)

export default function SiteHeader({
  showAnnouncement = true,
  announcementText = "購買 NEVERLAND 商品送吊飾",
  announcementBackground = "#000000",
  announcementTextColor = "#ffffff",
  announcementFontSize = 14,
  announcementSpeedSeconds = 30,
  navLinks = [],
  navFontSize = 16,
  logoImage,
  logoHeight = 30,
  background = "#ffffff",
  textColor = INK,
  showBorder = false,
}: SiteHeaderProps) {
  const link = useCountryPrefix()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className={inter.className} style={FULL_BLEED}>
      {showAnnouncement && announcementText && (
        <AnnouncementBar
          text={announcementText}
          background={announcementBackground}
          textColor={announcementTextColor}
          fontSize={announcementFontSize}
          speedSeconds={announcementSpeedSeconds}
        />
      )}
      <header
        className="relative"
        style={{
          background,
          color: textColor,
          borderBottom: showBorder ? "1px solid rgba(0,0,0,0.08)" : undefined,
        }}
      >
        <nav className="h-[54px] px-5 small:px-10 flex items-center justify-between">
          <div className="flex-1 basis-0 flex items-center">
            <button
              type="button"
              aria-label="選單"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="small:hidden -ml-1 p-1 text-[20px] leading-none"
            >
              {menuOpen ? "✕" : "☰"}
            </button>
            <ul
              className="hidden small:flex items-center gap-x-5 font-medium uppercase"
              style={{ fontSize: navFontSize }}
            >
              {navLinks.map((item, i) => (
                <li key={i}>
                  <a href={link(item.href)} className="hover:opacity-60 transition-opacity">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <a
            href={link("/")}
            className="flex items-center hover:opacity-80"
            data-testid="nav-store-link"
          >
            {logoImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={legacyImageUrl(logoImage)} alt="Neverland" style={{ height: logoHeight, width: "auto" }} />
            ) : (
              <span className="text-[22px] font-black tracking-[-0.02em]">NEVERLAND</span>
            )}
          </a>

          <div className="flex-1 basis-0 flex items-center justify-end gap-x-5 text-[14px]">
            <a href={link("/search")} aria-label="搜尋" className="hover:opacity-60" data-testid="nav-search-button">
              <SearchIcon />
            </a>
            <a href={link("/account")} aria-label="會員" className="hidden small:block hover:opacity-60" data-testid="nav-account-link">
              <AccountIcon />
            </a>
            <CartDropdown />
          </div>
        </nav>

        {menuOpen && (
          <ul
            className="small:hidden absolute inset-x-0 top-full z-50 px-5 py-4 flex flex-col gap-y-4 text-[16px] font-medium uppercase shadow-lg"
            style={{ background }}
          >
            {navLinks.map((item, i) => (
              <li key={i}>
                <a href={link(item.href)}>{item.label}</a>
              </li>
            ))}
            <li>
              <a href={link("/account")}>Account</a>
            </li>
          </ul>
        )}
      </header>
    </div>
  )
}
