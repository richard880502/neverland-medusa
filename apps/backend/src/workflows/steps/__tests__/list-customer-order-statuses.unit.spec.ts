/**
 * 純函式測試，鎖住會員訂單 id 的格式整理與數量上限。
 */

import {
  MAX_ORDER_STATUS_IDS,
  sanitizeOrderIds,
} from "../list-customer-order-statuses"

describe("sanitizeOrderIds", () => {
  it("不是陣列時回空陣列", () => {
    expect(sanitizeOrderIds(undefined)).toEqual([])
    expect(sanitizeOrderIds(null)).toEqual([])
    expect(sanitizeOrderIds("order_1")).toEqual([])
    expect(sanitizeOrderIds({ order_id: "order_1" })).toEqual([])
  })

  it("只留下字串，去掉頭尾空白和空字串", () => {
    expect(
      sanitizeOrderIds([
        "order_1",
        " order_2 ",
        "",
        3,
        null,
        { $ne: "" },
      ])
    ).toEqual(["order_1", "order_2"])
  })

  it("重複的 id 只留一個", () => {
    expect(sanitizeOrderIds(["order_1", "order_2", "order_1"])).toEqual([
      "order_1",
      "order_2",
    ])
  })

  it("超過上限的部分忽略", () => {
    const ids = Array.from(
      { length: 60 },
      (_, index) => `order_${index + 1}`
    )

    expect(sanitizeOrderIds(ids)).toEqual(
      ids.slice(0, MAX_ORDER_STATUS_IDS)
    )
  })
})
