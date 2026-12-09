import { getBaseURL } from "@lib/util/env"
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
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="en" data-mode="light" className={openSans.variable}>
      <head>
        <link rel="ucp" href="/.well-known/ucp" />
      </head>
      <body>
        <main className="relative">{props.children}</main>
      </body>
    </html>
  )
}
