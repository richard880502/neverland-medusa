import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * 不透明亂數 token/code——跟 neverland-erp 已驗證的實作一致：只有雜湊
 * 落地資料庫，明文只在發出去的那個回應裡出現一次。
 */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url")
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/**
 * PKCE S256 驗證：把 code_verifier 雜湊、base64url 編碼後跟
 * code_challenge 比對。用 timingSafeEqual 而不是 ===，避免字串比較的
 * timing side channel——兩個字串長度不同時直接視為不通過，不呼叫
 * timingSafeEqual（它要求兩個 buffer 長度相同，否則會丟例外）。
 */
export function verifyPkceS256(
  codeVerifier: string,
  codeChallenge: string
): boolean {
  const computed = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url")

  const computedBuffer = Buffer.from(computed)
  const challengeBuffer = Buffer.from(codeChallenge)

  if (computedBuffer.length !== challengeBuffer.length) {
    return false
  }

  return timingSafeEqual(computedBuffer, challengeBuffer)
}

export function generateClientId(): string {
  return `mcp_client_${randomBytes(16).toString("hex")}`
}

export function generateBatchId(): string {
  return `mcp_batch_${randomBytes(16).toString("hex")}`
}

export function generateOperationId(): string {
  return `mcp_operation_${randomBytes(16).toString("hex")}`
}
