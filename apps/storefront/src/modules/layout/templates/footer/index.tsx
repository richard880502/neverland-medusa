import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { mediaUrl } from "@lib/util/media-url"
import { INSTAGRAM_URL } from "@lib/util/site"

// Matches neverland-shop.com's real 3-column footer (About / Customer
// Service / Contact Us) - no dynamic category/collection nav, same as the
// real site.
const PAYMENT_METHODS_IMAGE =
  mediaUrl("--2025-02-16-13.10.13-01M9EW9AXM9N4VDBD7MHBEP2M8.png")

// 版權年份自動顯示今年（台灣時間），不用每年手動改
const currentYear = () =>
  new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Taipei",
    year: "numeric",
  }).format(new Date())

const footerStyle = {
  backgroundColor: "#fff",
  borderTop: "1px solid #eee",
  fontFamily: "Arial, sans-serif",
  color: "#202020",
} as const

const columnsStyle = {
  maxWidth: "860px",
  margin: "0 auto",
  padding: "64px 20px 48px",
} as const

const headingStyle = {
  fontSize: "20px",
  fontWeight: 600,
  color: "#0d0f0f",
  marginBottom: "18px",
} as const

const columnStyle = {
  display: "grid",
  gridTemplateColumns: "1fr",
  gap: "10px",
  fontSize: "15px",
  lineHeight: 1.4,
  color: "#202020",
  textAlign: "left",
} as const

const linkClassName = "no-underline text-[#202020] hover:text-[#666]"

export default function Footer() {
  return (
    <footer className="w-full" style={footerStyle}>
      <div
        className="grid grid-cols-1 small:grid-cols-3 gap-y-10 small:gap-x-10"
        style={columnsStyle}
      >
        <div>
          <h3 style={headingStyle}>About</h3>
          <div style={columnStyle}>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noreferrer"
              className={linkClassName}
            >
              NEVERLAND
            </a>
            <span>統一編號 60343390</span>
          </div>
        </div>

        <div>
          <h3 style={headingStyle}>Customer Service</h3>
          <div style={columnStyle}>
            <LocalizedClientLink className={linkClassName} href="/shipping">
              付款與運送方式
            </LocalizedClientLink>
            <LocalizedClientLink className={linkClassName} href="/returns">
              退換貨政策
            </LocalizedClientLink>
            <LocalizedClientLink className={linkClassName} href="/privacy">
              隱私權政策
            </LocalizedClientLink>
            <LocalizedClientLink className={linkClassName} href="/terms">
              購物須知
            </LocalizedClientLink>
          </div>
        </div>

        <div>
          <h3 style={headingStyle}>Contact Us</h3>
          <div style={columnStyle}>
            <a
              href="mailto:neverland1332@gmail.com"
              className={linkClassName}
            >
              E-mail: neverland1332@gmail.com
            </a>
            <span>Customer Service － Opening Hour</span>
            <span>Mon.－Sat. 10:00 a.m. - 18:00 p.m.</span>
          </div>
        </div>
      </div>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={PAYMENT_METHODS_IMAGE}
        alt="Visa、Mastercard、JCB、全家、7-ELEVEN"
        loading="lazy"
        style={{
          width: "289px",
          height: "auto",
          margin: "8px auto 40px",
          display: "block",
        }}
      />

      <div
        className="w-full"
        style={{
          backgroundColor: "#000",
          color: "#fff",
          fontSize: "12px",
          textAlign: "center",
          padding: "12px 20px",
        }}
      >
        Copyright {currentYear()} NEVERLAND- ALL RIGHTS RESERVED
      </div>
    </footer>
  )
}
