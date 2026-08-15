import {
  EXTRA_DATA_MAX_LENGTH,
  MAP_MERCHANT_TRADE_NO_PREFIX,
  MAP_NONCE_LENGTH,
  MAP_NONCE_TTL_MS,
  MERCHANT_TRADE_NO_MAX_LENGTH,
  buildMapMerchantTradeNo,
  checkMapNonce,
  generateMapNonce,
  mapNonceExpiry,
} from "../lib/nonce"

describe("選店一次性短碼", () => {
  it("長度與字元集固定，且塞得進只有 20 字元的 ExtraData", () => {
    const nonce = generateMapNonce()

    expect(nonce).toHaveLength(MAP_NONCE_LENGTH)
    expect(nonce).toMatch(/^[0-9A-Z]+$/)
    expect(nonce.length).toBeLessThanOrEqual(EXTRA_DATA_MAX_LENGTH)
  })

  it("不會重複（這是它能當識別碼的前提）", () => {
    const seen = new Set<string>()
    for (let i = 0; i < 500; i++) {
      seen.add(generateMapNonce())
    }
    expect(seen.size).toBe(500)
  })

  it("由短碼組出的 MerchantTradeNo 不超過 20 字元", () => {
    const tradeNo = buildMapMerchantTradeNo(generateMapNonce())

    expect(tradeNo.startsWith(MAP_MERCHANT_TRADE_NO_PREFIX)).toBe(true)
    expect(tradeNo.length).toBeLessThanOrEqual(MERCHANT_TRADE_NO_MAX_LENGTH)
  })

  it("剛發出的短碼可以使用", () => {
    const now = new Date("2026-08-15T10:00:00.000Z")

    expect(
      checkMapNonce(
        {
          nonce: "ABC",
          cart_id: "cart_01",
          logistics_sub_type: "UNIMARTC2C",
          expires_at: mapNonceExpiry(now),
        },
        now
      )
    ).toEqual({ usable: true })
  })

  it("過期的短碼不能使用", () => {
    const issuedAt = new Date("2026-08-15T10:00:00.000Z")
    const later = new Date(issuedAt.getTime() + MAP_NONCE_TTL_MS + 1000)

    expect(
      checkMapNonce(
        {
          nonce: "ABC",
          cart_id: "cart_01",
          logistics_sub_type: "UNIMARTC2C",
          expires_at: mapNonceExpiry(issuedAt),
        },
        later
      )
    ).toEqual({ usable: false, reason: "expired" })
  })

  it("用過的短碼不能再用（單次使用）", () => {
    const now = new Date("2026-08-15T10:00:00.000Z")

    expect(
      checkMapNonce(
        {
          nonce: "ABC",
          cart_id: "cart_01",
          logistics_sub_type: "UNIMARTC2C",
          expires_at: mapNonceExpiry(now),
          consumed_at: now,
        },
        now
      )
    ).toEqual({ usable: false, reason: "consumed" })
  })

  it("查不到的短碼回 not_found，不會誤判成可用", () => {
    expect(checkMapNonce(null)).toEqual({ usable: false, reason: "not_found" })
    expect(checkMapNonce(undefined)).toEqual({ usable: false, reason: "not_found" })
  })

  it("expires_at 是字串（從資料庫讀回的形式）也能正確判斷", () => {
    const now = new Date("2026-08-15T10:00:00.000Z")

    expect(
      checkMapNonce(
        {
          nonce: "ABC",
          cart_id: "cart_01",
          logistics_sub_type: "UNIMARTC2C",
          expires_at: "2026-08-15T10:20:00.000Z",
        },
        now
      )
    ).toEqual({ usable: true })

    expect(
      checkMapNonce(
        {
          nonce: "ABC",
          cart_id: "cart_01",
          logistics_sub_type: "UNIMARTC2C",
          expires_at: "2026-08-15T09:59:59.000Z",
        },
        now
      )
    ).toEqual({ usable: false, reason: "expired" })
  })
})
