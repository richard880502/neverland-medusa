import { createHmac } from "node:crypto"
import { verifyErpNotification } from "../lib/verify-notification"

describe("verifyErpNotification", () => {
  const body = '{"skus":["SKU-A"]}'
  const timestamp = "1796947200"
  const secret = "secret"
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex")

  it("accepts a current correctly signed body", () => {
    expect(verifyErpNotification(body, timestamp, signature, secret, 1796947200_000)).toBe(true)
  })

  it("rejects stale and tampered notifications", () => {
    expect(verifyErpNotification(body, timestamp, signature, secret, 1796947601_000)).toBe(false)
    expect(verifyErpNotification(`${body} `, timestamp, signature, secret, 1796947200_000)).toBe(false)
  })
})
