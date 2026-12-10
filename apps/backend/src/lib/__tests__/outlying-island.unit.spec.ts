import {
  isOptionAllowedForAddress,
  isOutlyingIslandPostalCode,
} from "../outlying-island"

describe("isOutlyingIslandPostalCode", () => {
  it.each([
    "209", "210", "211", "212",
    "880", "881", "882", "883", "884", "885",
    "890", "891", "892", "893", "894", "896",
    "951", "952",
  ])("%s 是外島", (code) => {
    expect(isOutlyingIslandPostalCode(code)).toBe(true)
  })

  it.each(["100", "208", "213", "886", "889", "895", "897", "950", "953", "", null, undefined])(
    "%s 不是外島",
    (code) => {
      expect(isOutlyingIslandPostalCode(code as string | null | undefined)).toBe(false)
    }
  )

  it("只看前三碼，容許 3+2 碼與空白", () => {
    expect(isOutlyingIslandPostalCode("88041")).toBe(true)
    expect(isOutlyingIslandPostalCode(" 880 ")).toBe(true)
    expect(isOutlyingIslandPostalCode("10041")).toBe(false)
  })
})

describe("isOptionAllowedForAddress", () => {
  const island = [{ attribute: "is_outlying_island", operator: "eq", value: "true" }]
  const mainland = [{ attribute: "is_outlying_island", operator: "ne", value: "true" }]

  it("外島選項只允許外島地址", () => {
    expect(isOptionAllowedForAddress(island, true)).toBe(true)
    expect(isOptionAllowedForAddress(island, false)).toBe(false)
  })

  it("本島選項不允許外島地址", () => {
    expect(isOptionAllowedForAddress(mainland, true)).toBe(false)
    expect(isOptionAllowedForAddress(mainland, false)).toBe(true)
  })

  it("沒有外島規則的選項一律允許，其他規則不影響", () => {
    expect(isOptionAllowedForAddress([], true)).toBe(true)
    expect(isOptionAllowedForAddress(undefined, true)).toBe(true)
    expect(
      isOptionAllowedForAddress(
        [{ attribute: "enabled_in_store", operator: "eq", value: "true" }],
        true
      )
    ).toBe(true)
  })
})
