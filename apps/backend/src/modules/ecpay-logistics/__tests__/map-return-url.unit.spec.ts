import { safeStorefrontReturnUrl } from "../../../lib/storefront-return-url"
import { resolveMapReturnUrl } from "../lib/nonce"

describe("選店完成後的導回網址", () => {
  const original = process.env.STOREFRONT_RETURN_ORIGINS

  beforeEach(() => {
    process.env.STOREFRONT_RETURN_ORIGINS = "https://shop.example.com"
  })

  afterAll(() => {
    if (original === undefined) {
      delete process.env.STOREFRONT_RETURN_ORIGINS
    } else {
      process.env.STOREFRONT_RETURN_ORIGINS = original
    }
  })

  const fallback = "https://admin-default.example.com/checkout"

  it("前台帶來的白名單網址優先於後台預設值", () => {
    expect(
      resolveMapReturnUrl(
        "https://shop.example.com/tw/checkout?step=delivery",
        fallback,
        safeStorefrontReturnUrl
      )
    ).toBe("https://shop.example.com/tw/checkout?step=delivery")
  })

  it("不在白名單的網址（開放式轉址）一律退回後台預設值", () => {
    expect(
      resolveMapReturnUrl(
        "https://evil.example.org/phish",
        fallback,
        safeStorefrontReturnUrl
      )
    ).toBe(fallback)
  })

  it("沒帶網址時用後台預設值；兩者都沒有則為 undefined", () => {
    expect(resolveMapReturnUrl(null, fallback, safeStorefrontReturnUrl)).toBe(
      fallback
    )
    expect(
      resolveMapReturnUrl(undefined, undefined, safeStorefrontReturnUrl)
    ).toBeUndefined()
  })

  it("短碼存進去之後白名單被收回，讀出時會再驗一次", () => {
    const stored = "https://shop.example.com/tw/checkout"
    process.env.STOREFRONT_RETURN_ORIGINS = "https://other.example.com"
    expect(resolveMapReturnUrl(stored, fallback, safeStorefrontReturnUrl)).toBe(
      fallback
    )
  })
})
