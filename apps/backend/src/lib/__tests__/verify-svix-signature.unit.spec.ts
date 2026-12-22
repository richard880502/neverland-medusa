import { verifySvixSignature } from "../verify-svix-signature"

const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"
const id = "msg_p5jXN8AQM9LWM0D4loKWxJek"
const timestamp = "1614265330"
const rawBody = '{"test": 2432232314}'
const signature = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE="
const now = 1614265330 * 1000
const headers = { id, timestamp, signature }

describe("verifySvixSignature", () => {
  it("有效的測試向量通過驗證", () => {
    expect(verifySvixSignature({ rawBody, headers, secret, now })).toBe(true)
  })

  it("Buffer 形式的原始內容通過驗證", () => {
    expect(
      verifySvixSignature({
        rawBody: Buffer.from(rawBody),
        headers,
        secret,
        now,
      }),
    ).toBe(true)
  })

  it("沒有 whsec_ 前綴的 secret 通過驗證", () => {
    expect(
      verifySvixSignature({
        rawBody,
        headers,
        secret: secret.replace("whsec_", ""),
        now,
      }),
    ).toBe(true)
  })

  it("錯誤的 v1 簽章與其他版本不影響後續驗證", () => {
    expect(
      verifySvixSignature({
        rawBody,
        headers: {
          ...headers,
          signature:
            "v1,A0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE= v1a,xxx " +
            signature,
        },
        secret,
        now,
      }),
    ).toBe(true)
  })

  it("原始內容多一個空白時驗證失敗", () => {
    expect(
      verifySvixSignature({ rawBody: rawBody + " ", headers, secret, now }),
    ).toBe(false)
  })

  it("使用其他 secret 時驗證失敗", () => {
    const anotherSecret =
      "whsec_" + Buffer.from("another-secret").toString("base64")
    expect(
      verifySvixSignature({ rawBody, headers, secret: anotherSecret, now }),
    ).toBe(false)
  })

  it("時間差超過五分鐘時驗證失敗", () => {
    expect(
      verifySvixSignature({
        rawBody,
        headers,
        secret,
        now: now + 301 * 1000,
      }),
    ).toBe(false)
    expect(
      verifySvixSignature({
        rawBody,
        headers,
        secret,
        now: now - 301 * 1000,
      }),
    ).toBe(false)
  })

  it("時間差剛好五分鐘時驗證通過", () => {
    expect(
      verifySvixSignature({
        rawBody,
        headers,
        secret,
        now: now + 300 * 1000,
      }),
    ).toBe(true)
  })

  it.each([
    { ...headers, id: undefined },
    { ...headers, timestamp: undefined },
    { ...headers, signature: undefined },
  ])(
    "缺少 id、timestamp 或 signature 時驗證失敗",
    (incompleteHeaders) => {
      expect(
        verifySvixSignature({
          rawBody,
          headers: incompleteHeaders,
          secret,
          now,
        }),
      ).toBe(false)
    },
  )

  it("rawBody 未定義時驗證失敗", () => {
    expect(
      verifySvixSignature({ rawBody: undefined, headers, secret, now }),
    ).toBe(false)
  })

  it("timestamp 非數字時驗證失敗", () => {
    expect(
      verifySvixSignature({
        rawBody,
        headers: { ...headers, timestamp: "not-a-number" },
        secret,
        now,
      }),
    ).toBe(false)
  })

  it("secret 為空時驗證失敗", () => {
    expect(
      verifySvixSignature({ rawBody, headers, secret: "", now }),
    ).toBe(false)
  })
})
