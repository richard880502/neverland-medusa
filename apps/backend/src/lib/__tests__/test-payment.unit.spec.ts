import { isTestPaymentAllowed } from "../test-payment"

describe("isTestPaymentAllowed", () => {
  it("is refused in production by default", () => {
    expect(isTestPaymentAllowed({ NODE_ENV: "production" })).toBe(false)
  })

  it("can be enabled in production explicitly", () => {
    expect(
      isTestPaymentAllowed({ NODE_ENV: "production", ALLOW_TEST_PAYMENT: "true" })
    ).toBe(true)
  })

  it("is allowed in development/test unless disabled", () => {
    expect(isTestPaymentAllowed({ NODE_ENV: "development" })).toBe(true)
    expect(isTestPaymentAllowed({ NODE_ENV: "test" })).toBe(true)
    expect(
      isTestPaymentAllowed({ NODE_ENV: "development", ALLOW_TEST_PAYMENT: "false" })
    ).toBe(false)
  })
})
