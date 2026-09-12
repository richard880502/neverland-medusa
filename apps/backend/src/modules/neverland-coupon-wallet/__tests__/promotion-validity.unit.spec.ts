import {
  isPromotionCurrentlyClaimable,
  describePromotionInvalidReason,
} from "../lib/promotion-validity"

const NOW = new Date("2026-09-11T00:00:00.000Z")

describe("isPromotionCurrentlyClaimable / describePromotionInvalidReason", () => {
  it("status 是 active、沒有用量上限、沒有 campaign 時可以領取", () => {
    expect(
      isPromotionCurrentlyClaimable({ status: "active" }, NOW)
    ).toBe(true)
    expect(
      describePromotionInvalidReason({ status: "active" }, NOW)
    ).toBeNull()
  })

  it("status 是 draft 或 inactive 都不能領取", () => {
    expect(isPromotionCurrentlyClaimable({ status: "draft" }, NOW)).toBe(false)
    expect(isPromotionCurrentlyClaimable({ status: "inactive" }, NOW)).toBe(false)
    expect(describePromotionInvalidReason({ status: "inactive" }, NOW)).toBe(
      "這張優惠券目前未啟用。"
    )
  })

  it("用量已達上限時不能領取", () => {
    const signals = { status: "active" as const, limit: 100, used: 100 }
    expect(isPromotionCurrentlyClaimable(signals, NOW)).toBe(false)
    expect(describePromotionInvalidReason(signals, NOW)).toBe(
      "這張優惠券已達使用上限。"
    )
  })

  it("用量還沒到上限時可以領取", () => {
    expect(
      isPromotionCurrentlyClaimable(
        { status: "active", limit: 100, used: 99 },
        NOW
      )
    ).toBe(true)
  })

  it("沒有設用量上限（limit 是 null）時不受 used 影響", () => {
    expect(
      isPromotionCurrentlyClaimable(
        { status: "active", limit: null, used: 999999 },
        NOW
      )
    ).toBe(true)
  })

  it("掛的 campaign 已經過期時不能領取", () => {
    const signals = {
      status: "active" as const,
      campaignEndsAt: "2026-01-01T00:00:00.000Z",
    }
    expect(isPromotionCurrentlyClaimable(signals, NOW)).toBe(false)
    expect(describePromotionInvalidReason(signals, NOW)).toBe(
      "這張優惠券已經過期。"
    )
  })

  it("掛的 campaign 還沒到期時可以領取", () => {
    expect(
      isPromotionCurrentlyClaimable(
        { status: "active", campaignEndsAt: "2027-01-01T00:00:00.000Z" },
        NOW
      )
    ).toBe(true)
  })

  it("完全沒有掛 campaign（campaignEndsAt 是 null）不受到期日影響", () => {
    expect(
      isPromotionCurrentlyClaimable(
        { status: "active", campaignEndsAt: null },
        NOW
      )
    ).toBe(true)
  })
})
