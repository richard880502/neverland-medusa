import { classifyWalletEntry } from "../lib/wallet-classification"

describe("classifyWalletEntry", () => {
  it("used_at 有值時一律分類成已使用，不管促銷碼現在有效與否", () => {
    expect(
      classifyWalletEntry({ used_at: "2026-09-01T00:00:00.000Z" }, true)
    ).toBe("used")
    expect(
      classifyWalletEntry({ used_at: "2026-09-01T00:00:00.000Z" }, false)
    ).toBe("used")
  })

  it("used_at 是 null 且促銷碼目前有效時分類成可使用", () => {
    expect(classifyWalletEntry({ used_at: null }, true)).toBe("available")
  })

  it("used_at 是 null 但促銷碼已經失效時分類成已失效", () => {
    expect(classifyWalletEntry({ used_at: null }, false)).toBe("expired")
  })
})
