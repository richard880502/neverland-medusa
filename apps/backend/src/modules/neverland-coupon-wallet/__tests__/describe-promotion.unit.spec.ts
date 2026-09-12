import { describePromotionForDisplay } from "../lib/describe-promotion"

describe("describePromotionForDisplay", () => {
  it("百分比折扣組成「折扣 N%」", () => {
    expect(
      describePromotionForDisplay({ type: "percentage", value: 10 })
    ).toBe("折扣 10%")
  })

  it("TWD 固定金額折抵組成「折抵 NT$金額」，千分位逗號、無小數", () => {
    expect(
      describePromotionForDisplay({
        type: "fixed",
        value: 1500,
        currency_code: "twd",
      })
    ).toBe("折抵 NT$1,500")
  })

  it("非 TWD 幣別的固定金額改用幣別代碼前綴", () => {
    expect(
      describePromotionForDisplay({
        type: "fixed",
        value: 10,
        currency_code: "usd",
      })
    ).toBe("折抵 USD 10")
  })

  it("沒有 application_method 或 value 是 null 時回傳通用文案", () => {
    expect(describePromotionForDisplay(null)).toBe("優惠券")
    expect(describePromotionForDisplay({ type: "percentage", value: null })).toBe(
      "優惠券"
    )
  })
})
