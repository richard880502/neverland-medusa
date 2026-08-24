import { createHash } from "node:crypto"

import {
  generateBatchId,
  generateClientId,
  generateOpaqueToken,
  generateOperationId,
  hashToken,
  verifyPkceS256,
} from "../lib/tokens"

describe("generateOpaqueToken／hashToken", () => {
  it("每次產生的 token 都不一樣", () => {
    expect(generateOpaqueToken()).not.toBe(generateOpaqueToken())
  })

  it("雜湊是對應 token 的 SHA-256 hex", () => {
    const token = generateOpaqueToken()
    const expected = createHash("sha256").update(token).digest("hex")

    expect(hashToken(token)).toBe(expected)
  })

  it("同一個 token 雜湊出來的結果穩定不變", () => {
    const token = "fixed-token-for-test"
    expect(hashToken(token)).toBe(hashToken(token))
  })
})

describe("verifyPkceS256", () => {
  it("code_verifier 雜湊後跟 code_challenge 吻合就通過", () => {
    const verifier = "test-code-verifier-1234567890"
    const challenge = createHash("sha256").update(verifier).digest("base64url")

    expect(verifyPkceS256(verifier, challenge)).toBe(true)
  })

  it("code_verifier 不對就驗不過", () => {
    const challenge = createHash("sha256")
      .update("correct-verifier")
      .digest("base64url")

    expect(verifyPkceS256("wrong-verifier", challenge)).toBe(false)
  })

  it("challenge 長度不同時直接判定失敗，不呼叫 timingSafeEqual（否則會丟例外）", () => {
    const verifier = "some-verifier"
    expect(() => verifyPkceS256(verifier, "short")).not.toThrow()
    expect(verifyPkceS256(verifier, "short")).toBe(false)
  })

  it("空字串 challenge 也視為不通過", () => {
    expect(verifyPkceS256("any-verifier", "")).toBe(false)
  })
})

describe("generateClientId／generateBatchId", () => {
  it("client id 帶固定前綴，且每次不同", () => {
    const a = generateClientId()
    const b = generateClientId()

    expect(a).toMatch(/^mcp_client_[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
  })

  it("batch id 帶固定前綴，且每次不同", () => {
    const a = generateBatchId()
    const b = generateBatchId()

    expect(a).toMatch(/^mcp_batch_[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
  })

  it("operation id（Phase 4 訂單寫入用）帶固定前綴，且每次不同", () => {
    const a = generateOperationId()
    const b = generateOperationId()

    expect(a).toMatch(/^mcp_operation_[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
  })
})
