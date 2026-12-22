/**
 * 驗證 Resend webhook 的簽章（Resend 用的是 Svix 的規格）。
 *
 * 簽章算的是「編號.時間.原始內容」，所以一定要拿還沒解析過的原始內容來驗，
 * 重新 JSON.stringify 的內容可能差一個空白就對不上。
 */

import { createHmac, timingSafeEqual } from "node:crypto"

export type SvixHeaders = {
  id?: string
  timestamp?: string
  signature?: string
}

// 時間差太多代表是舊通知被重放
const TOLERANCE_SECONDS = 300

export function verifySvixSignature(input: {
  rawBody: string | Buffer | undefined
  headers: SvixHeaders
  secret: string
  now?: number // milliseconds, default Date.now()
}): boolean {
  try {
    const { rawBody, headers, secret } = input
    const { id, timestamp, signature } = headers

    if (
      rawBody === undefined ||
      !id ||
      !timestamp ||
      !signature ||
      !/^\d+$/.test(timestamp)
    ) {
      return false
    }

    const now = input.now ?? Date.now()
    if (Math.abs(Number(timestamp) * 1000 - now) > TOLERANCE_SECONDS * 1000) {
      return false
    }

    const encodedSecret = secret.startsWith("whsec_")
      ? secret.slice(6)
      : secret
    const key = Buffer.from(encodedSecret, "base64")
    if (key.length === 0) {
      return false
    }

    const hmac = createHmac("sha256", key)
    hmac.update(`${id}.${timestamp}.`)
    hmac.update(rawBody)
    const expected = hmac.digest()

    for (const entry of signature.split(" ")) {
      const separator = entry.indexOf(",")
      if (separator === -1 || entry.slice(0, separator) !== "v1") {
        continue
      }

      const candidate = Buffer.from(entry.slice(separator + 1), "base64")
      if (
        candidate.length === expected.length &&
        timingSafeEqual(candidate, expected)
      ) {
        return true
      }
    }

    return false
  } catch {
    return false
  }
}
