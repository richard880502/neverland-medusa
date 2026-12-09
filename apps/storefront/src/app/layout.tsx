import { getBaseURL } from "@lib/util/env"
import { Metadata } from "next"
import { Open_Sans } from "next/font/google"
import "styles/globals.css"

// Matches neverland-shop.com's body font (Open Sans via OceanWP/Elementor).
const openSans = Open_Sans({
  subsets: ["latin"],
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
