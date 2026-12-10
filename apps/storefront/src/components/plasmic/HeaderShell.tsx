"use client"

import { usePathname } from "next/navigation"
import { isInnerPage } from "./SiteHeader"

/**
 * 包住 Plasmic 頁首的外框。正式站首頁的頁首會跟著捲走；其他頁整個頁首
 * （公告列＋選單列）固定在畫面上方。sticky 要放在這一層，因為裡面的元素
 * 只有頁首那麼高，放在裡面黏不住。
 */
export default function HeaderShell({ children }: { children: React.ReactNode }) {
  const inner = isInnerPage(usePathname())
  return (
    <div
      className={`${inner ? "sticky top-0" : "relative"} z-50 [&>*]:!w-full [&>*]:!max-w-none`}
    >
      {children}
    </div>
  )
}
