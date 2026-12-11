import { createHmac, timingSafeEqual } from "node:crypto"

const MAX_AGE_SECONDS = 5 * 60

export function verifyErpNotification(
  body: string,
  timestampValue: string | undefined,
  signature: string | undefined,
  secret: string | undefined,
  now = Date.now()
) {
  if (!timestampValue || !signature || !secret) return false
  const timestamp = Number(timestampValue)
  if (!Number.isInteger(timestamp)) return false
  if (Math.abs(Math.floor(now / 1000) - timestamp) > MAX_AGE_SECONDS) return false
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex")
  const providedBuffer = Buffer.from(signature, "utf8")
  const expectedBuffer = Buffer.from(expected, "utf8")
  return providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
}
