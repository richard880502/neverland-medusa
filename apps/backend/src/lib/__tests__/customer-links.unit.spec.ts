import {
  buildAcceptOrderTransferLink,
  buildPasswordResetLink,
  buildTrackOrderLink,
  buildVerifyEmailLink,
} from "../customer-links"

const wp = { WORDPRESS_SITE_URL: "https://wp.example.com" }
const sf = { ...wp, STOREFRONT_URL: "https://shop.example.com/" }

describe("customer-links (WordPress fallback)", () => {
  it("keeps the legacy WordPress URLs when STOREFRONT_URL is unset", () => {
    expect(buildPasswordResetLink("a b", wp)).toBe(
      "https://wp.example.com/reset-password/?token=a%20b"
    )
    expect(buildVerifyEmailLink("c1", wp)).toBe(
      "https://wp.example.com/verify-email/?code=c1"
    )
    expect(buildTrackOrderLink("NL1", "a+b@x.com", wp)).toBe(
      "https://wp.example.com/track-order/?nvmd_order_code=NL1&nvmd_order_email=a%2Bb%40x.com"
    )
    expect(buildAcceptOrderTransferLink("order_1", "t", wp)).toBe(
      "https://wp.example.com/accept-order-transfer/?order_id=order_1&token=t"
    )
  })

  it("falls back to an empty prefix when nothing is configured", () => {
    expect(buildVerifyEmailLink("c", {})).toBe("/verify-email/?code=c")
  })
})

describe("customer-links (storefront)", () => {
  it("uses storefront routes under the default tw region", () => {
    expect(buildPasswordResetLink("tok", sf)).toBe(
      "https://shop.example.com/tw/reset-password?token=tok"
    )
    expect(buildVerifyEmailLink("c1", sf)).toBe(
      "https://shop.example.com/tw/verify-account?code=c1"
    )
    expect(buildTrackOrderLink("NL1", "a@x.com", sf)).toBe(
      "https://shop.example.com/tw/track-order?order_code=NL1&email=a%40x.com"
    )
    expect(buildAcceptOrderTransferLink("order_1", "t", sf)).toBe(
      "https://shop.example.com/tw/order/order_1/transfer/t"
    )
  })

  it("honours STOREFRONT_DEFAULT_REGION", () => {
    expect(
      buildVerifyEmailLink("c", { ...sf, STOREFRONT_DEFAULT_REGION: "jp" })
    ).toBe("https://shop.example.com/jp/verify-account?code=c")
  })
})
