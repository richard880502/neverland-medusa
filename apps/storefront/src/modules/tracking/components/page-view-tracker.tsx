"use client"

import { trackPageView } from "@lib/tracking/events"
import { usePathname } from "next/navigation"
import { useEffect } from "react"

// 放在模組層級：(main) 與 (checkout) 兩組 layout 之間換頁時元件會重新掛載，
// 用 ref 會把換頁誤當成第一次載入而漏送。
let lastPath: string | null = null

/** 站內換頁時補送 page view；第一次載入由載入程式自己送，這裡跳過避免重複計算。 */
export default function PageViewTracker() {
  const pathname = usePathname()

  useEffect(() => {
    if (lastPath === null) {
      lastPath = pathname
      return
    }
    if (lastPath === pathname) return
    lastPath = pathname
    trackPageView()
  }, [pathname])

  return null
}
