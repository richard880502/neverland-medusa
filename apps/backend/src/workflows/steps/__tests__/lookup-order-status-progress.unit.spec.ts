/**
 * 純函式測試，鎖住訂單狀態查詢頁進度條的階段判斷邏輯（見
 * ../lib/order-status-view.ts 的 deriveProgress()）——超商取貨跟宅配用不同
 * 的階段名稱，且要正確處理取消／逾期退回這種不落在線性進度上的情況。
 */

import { deriveProgress, formatLogisticsNumber } from "../lib/order-status-view"

function baseOrder(overrides: Partial<Parameters<typeof deriveProgress>[0]> = {}) {
  return {
    id: "order_1",
    email: "test@example.com",
    status: "pending",
    created_at: "2026-09-11T00:00:00.000Z",
    currency_code: "twd",
    total: 100,
    subtotal: 100,
    metadata: null,
    items: [],
    shipping_methods: [],
    payment_collections: [],
    fulfillments: [],
    ...overrides,
  }
}

describe("deriveProgress — 超商取貨（有 ecpay_logistics_order）", () => {
  it("還沒有任何語意狀態時停在「正在處理」（index 1）", () => {
    const result = deriveProgress(baseOrder(), {
      semantic_stage: null,
      last_status_at: null,
    })
    expect(result.stage_labels).toEqual(["下達訂單", "正在處理", "已寄出", "備妥待取", "已取貨"])
    expect(result.active_index).toBe(1)
    expect(result.is_failed).toBe(false)
  })

  it("shipped → 「已寄出」（index 2）", () => {
    const result = deriveProgress(baseOrder(), {
      semantic_stage: "shipped",
      last_status_at: "2026/09/10 10:00:00",
    })
    expect(result.active_index).toBe(2)
    expect(result.updated_at).toBe("2026/09/10 10:00:00")
  })

  it("arrived → 「備妥待取」（index 3）", () => {
    const result = deriveProgress(baseOrder(), {
      semantic_stage: "arrived",
      last_status_at: "2026/09/11 10:00:00",
    })
    expect(result.active_index).toBe(3)
    expect(result.updated_at).toBe("2026/09/11 10:00:00")
  })

  it("picked_up → 「已取貨」（index 4）", () => {
    const result = deriveProgress(baseOrder(), {
      semantic_stage: "picked_up",
      last_status_at: "2026/09/12 09:00:00",
    })
    expect(result.active_index).toBe(4)
  })

  it("delivery_failed → 失敗狀態，不落在線性進度上（index -1）", () => {
    const result = deriveProgress(baseOrder(), {
      semantic_stage: "delivery_failed",
      last_status_at: "2026/09/20 00:00:00",
    })
    expect(result.active_index).toBe(-1)
    expect(result.is_failed).toBe(true)
    expect(result.failed_label).toBe("逾期未取，已退回")
  })

  it("訂單本身被取消時，即使物流單顯示 arrived，也要以訂單取消為準", () => {
    const result = deriveProgress(
      baseOrder({ status: "canceled" }),
      { semantic_stage: "arrived", last_status_at: "2026/09/11 10:00:00" }
    )
    expect(result.active_index).toBe(-1)
    expect(result.failed_label).toBe("訂單已取消")
    expect(result.stage_labels).toEqual(["下達訂單", "正在處理", "已寄出", "備妥待取", "已取貨"])
  })
})

describe("deriveProgress — 宅配（沒有 ecpay_logistics_order，走 Medusa 原生 fulfillment）", () => {
  it("沒有 fulfillment 時停在「正在處理」（index 1），標籤用宅配那組", () => {
    const result = deriveProgress(baseOrder(), null)
    expect(result.stage_labels).toEqual(["下達訂單", "正在處理", "已出貨", "已送達"])
    expect(result.active_index).toBe(1)
  })

  it("已出貨（shipped_at 有值）→「已出貨」（index 2）", () => {
    const result = deriveProgress(
      baseOrder({
        fulfillments: [
          { shipped_at: "2026-09-11T00:00:00.000Z", delivered_at: null, canceled_at: null },
        ],
      }),
      null
    )
    expect(result.active_index).toBe(2)
    expect(result.updated_at).toBe("2026-09-11T00:00:00.000Z")
  })

  it("已送達（delivered_at 有值）→「已送達」（index 3）", () => {
    const result = deriveProgress(
      baseOrder({
        fulfillments: [
          {
            shipped_at: "2026-09-11T00:00:00.000Z",
            delivered_at: "2026-09-12T00:00:00.000Z",
            canceled_at: null,
          },
        ],
      }),
      null
    )
    expect(result.active_index).toBe(3)
    expect(result.updated_at).toBe("2026-09-12T00:00:00.000Z")
  })

  it("fulfillment 被取消 → 失敗狀態", () => {
    const result = deriveProgress(
      baseOrder({
        fulfillments: [
          { shipped_at: null, delivered_at: null, canceled_at: "2026-09-11T00:00:00.000Z" },
        ],
      }),
      null
    )
    expect(result.active_index).toBe(-1)
    expect(result.failed_label).toBe("出貨已取消")
  })
})

describe("formatLogisticsNumber", () => {
  it("7-ELEVEN（有 cvs_validation_no）→ 兩段直接相接，不加分隔符（實測比對過 ECPay 查詢 API 回應的 ShipmentNo 欄位）", () => {
    expect(formatLogisticsNumber("D8839867", "6712")).toBe("D88398676712")
  })

  it("其他超商（沒有 cvs_validation_no）→ 只回傳 cvs_payment_no 本身", () => {
    expect(formatLogisticsNumber("D8836193", null)).toBe("D8836193")
  })

  it("還沒有寄貨編號（綠界還沒建單成功）→ null", () => {
    expect(formatLogisticsNumber(null, "8931")).toBeNull()
    expect(formatLogisticsNumber(null, null)).toBeNull()
  })
})
