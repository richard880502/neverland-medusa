import { getBaseURL } from "@lib/util/env"
import {
  FACEBOOK_DOMAIN_VERIFICATION,
  GOOGLE_SITE_VERIFICATION,
} from "@lib/tracking/config"
import { VARIANT_FALLBACK_SCRIPT } from "@lib/util/image-variants"
import { IS_STAGING } from "@lib/util/site-env"
import { Metadata } from "next"
import localFont from "next/font/local"
import "styles/globals.css"

// Matches neverland-shop.com's body font (Open Sans via OceanWP/Elementor).
// 字型檔放在 repo 裡（Google Fonts 的 latin 可變字型），不在建置時下載：
// Coolify 主機對外網路不穩，next/font/google 抓不到字型會讓整個建置失敗。
const openSans = localFont({
  src: "../fonts/open-sans-latin-wght.woff2",
  weight: "300 800",
  style: "normal",
  variable: "--font-open-sans",
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
  // 網站擁有權驗證（跟正式站相同）
  verification: {
    google: GOOGLE_SITE_VERIFICATION,
    other: { "facebook-domain-verification": FACEBOOK_DOMAIN_VERIFICATION },
  },
  // staging 全站不給搜尋引擎收錄（子頁面的 robots 設定會蓋掉這裡，所以 robots.txt 也全站禁止）
  ...(IS_STAGING ? { robots: { index: false, follow: false } } : {}),
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="zh-TW" data-mode="light" className={openSans.variable}>
      <head>
        {/* 縮圖還沒做好時換回原圖，必須在任何圖片之前（docs/product-images.md） */}
        <script dangerouslySetInnerHTML={{ __html: VARIANT_FALLBACK_SCRIPT }} />
        <link rel="ucp" href="/.well-known/ucp" />
      </head>
      <body className="bg-white">
        <main className="relative">{props.children}</main>
      </body>
    </html>
  )
}
