"use client"

import type React from "react"
import { useParams } from "next/navigation"
import { isPlainClick } from "@lib/util/is-plain-click"
import {
  isSearchOverlayMounted,
  openSearch,
} from "@modules/search/components/search-overlay/store"

type SearchTriggerProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href"
>

// 按一下在原頁面打開浮動搜尋視窗；按著 Cmd／Ctrl 或頁面上沒有視窗時照舊連到 /search。
export default function SearchTrigger({
  onClick,
  ...props
}: SearchTriggerProps) {
  const params = useParams()
  const cc =
    typeof params?.countryCode === "string" ? params.countryCode : "tw"

  return (
    <a
      href={`/${cc}/search`}
      aria-haspopup="dialog"
      {...props}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented) return
        if (!isPlainClick(e) || !isSearchOverlayMounted()) return
        e.preventDefault()
        openSearch()
      }}
    />
  )
}
