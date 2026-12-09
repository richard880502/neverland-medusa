import { resolveReturnUrls } from "../lib/return-urls"
import { buildCheckoutParams } from "../lib/ecpay-aio"

const fallback = {
  orderResultUrl: "https://wp.example.com/checkout/result",
  clientBackUrl: "https://wp.example.com/cart",
}

describe("resolveReturnUrls", () => {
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

  it("uses allowlisted URLs from session data", () => {
    const r = resolveReturnUrls(
      {
        order_result_url: "https://shop.example.com/api/ecpay/order-result",
        client_back_url: "https://shop.example.com/tw/checkout",
      },
      fallback
    )
    expect(r.orderResultUrl).toBe("https://shop.example.com/api/ecpay/order-result")
    expect(r.clientBackUrl).toBe("https://shop.example.com/tw/checkout")
    expect(r.accepted).toEqual({
      order_result_url: "https://shop.example.com/api/ecpay/order-result",
      client_back_url: "https://shop.example.com/tw/checkout",
    })
  })

  it("falls back to settings for foreign origins, missing and non-string values", () => {
    const r = resolveReturnUrls(
      { order_result_url: "https://evil.example.net/x", client_back_url: 42 },
      fallback
    )
    expect(r.orderResultUrl).toBe(fallback.orderResultUrl)
    expect(r.clientBackUrl).toBe(fallback.clientBackUrl)
    expect(r.accepted).toEqual({})
    expect(resolveReturnUrls(undefined, fallback).orderResultUrl).toBe(
      fallback.orderResultUrl
    )
  })

  it("overrides flow into the signed ECPay params", () => {
    const r = resolveReturnUrls(
      { order_result_url: "https://shop.example.com/api/ecpay/order-result" },
      fallback
    )
    const params = buildCheckoutParams(
      {
        merchantId: "3002607",
        hashKey: "pwFHCqoQZGmho4w6",
        hashIv: "EkRm7iFT261dpevs",
        environment: "stage",
        returnUrl: "https://api.example.com/ecpay/callback",
        orderResultUrl: r.orderResultUrl,
        clientBackUrl: r.clientBackUrl,
      },
      {
        merchantTradeNo: "NLTEST0002",
        totalAmount: 100,
        itemName: "x",
        tradeDesc: "x",
        medusaSessionId: "payses_x",
      }
    )
    expect(params.OrderResultURL).toBe("https://shop.example.com/api/ecpay/order-result")
    expect(params.ClientBackURL).toBe(fallback.clientBackUrl)
  })
})
