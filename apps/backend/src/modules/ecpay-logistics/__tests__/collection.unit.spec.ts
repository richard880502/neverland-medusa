import { parseLogisticsCollection } from "../lib/collection"

describe("parseLogisticsCollection", () => {
  it("有代收、撥款日期是空的（正式站實際回應）：pending，手續費照樣讀得到", () => {
    const result = parseLogisticsCollection({
      CollectionAmount: "2380",
      CollectionChargeFee: "19",
      CollectionAllocateDate: "",
      CollectionAllocateAmount: "0",
    })

    expect(result).toEqual({
      state: "pending",
      amount: 2380,
      chargeFee: 19,
      allocateDate: null,
      allocateAmount: null,
    })
  })

  it("有撥款日期：allocated，撥款金額讀得出來", () => {
    const result = parseLogisticsCollection({
      CollectionAmount: "2292",
      CollectionChargeFee: "19",
      CollectionAllocateDate: "2026-12-25",
      CollectionAllocateAmount: "2292",
    })

    expect(result).toEqual({
      state: "allocated",
      amount: 2292,
      chargeFee: 19,
      allocateDate: "2026-12-25",
      allocateAmount: 2292,
    })
  })

  it("代收金額 0：不須代收貨款", () => {
    const result = parseLogisticsCollection({
      CollectionAmount: "0",
      CollectionChargeFee: "0",
      CollectionAllocateDate: "",
      CollectionAllocateAmount: "0",
    })

    expect(result).toEqual({
      state: "none",
      amount: 0,
      chargeFee: null,
      allocateDate: null,
      allocateAmount: null,
    })
  })

  it("完全沒有 CollectionAmount：回傳 null，不猜", () => {
    expect(parseLogisticsCollection({ CollectionChargeFee: "19" })).toBeNull()
  })

  it("CollectionAmount 不是數字：回傳 null", () => {
    expect(parseLogisticsCollection({ CollectionAmount: "abc" })).toBeNull()
  })

  it("CollectionAmount 是小數：回傳 null", () => {
    expect(parseLogisticsCollection({ CollectionAmount: "12.5" })).toBeNull()
  })

  it("撥款日期只有空白：還是 pending", () => {
    const result = parseLogisticsCollection({
      CollectionAmount: "2380",
      CollectionChargeFee: "19",
      CollectionAllocateDate: "   ",
      CollectionAllocateAmount: "0",
    })

    expect(result).toEqual({
      state: "pending",
      amount: 2380,
      chargeFee: 19,
      allocateDate: null,
      allocateAmount: null,
    })
  })

  it("手續費是空字串：chargeFee 為 null", () => {
    const result = parseLogisticsCollection({
      CollectionAmount: "2380",
      CollectionChargeFee: "",
      CollectionAllocateDate: "",
      CollectionAllocateAmount: "0",
    })

    expect(result).toEqual({
      state: "pending",
      amount: 2380,
      chargeFee: null,
      allocateDate: null,
      allocateAmount: null,
    })
  })
})
