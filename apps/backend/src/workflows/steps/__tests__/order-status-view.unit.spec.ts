/**
 * 純函式測試，鎖住 buildOrderStatusResult() 回傳給客人端的訂單狀態資料。
 */

import { buildOrderStatusResult } from "../lib/order-status-view"

function baseOrder(
  overrides: Partial<Parameters<typeof buildOrderStatusResult>[0]> = {}
) {
  return {
    id: "order_1",
    email: "test@example.com",
    status: "pending",
    created_at: "2026-09-11T00:00:00.000Z",
    currency_code: "twd",
    total: 0,
    subtotal: 1660,
    metadata: { order_code: "NL20261220-ABC123" },
    items: [
      {
        product_title: "測試商品",
        variant_title: "M",
        thumbnail: null,
        quantity: 2,
        unit_price: 790,
      },
    ],
    shipping_methods: [{ name: "超商取貨 7-ELEVEN" }],
    payment_collections: [{ status: "captured" }],
    fulfillments: [],
    ...overrides,
  }
}

describe("buildOrderStatusResult", () => {
  it("訂單編號取自 metadata.order_code；沒有時是空字串", () => {
    expect(buildOrderStatusResult(baseOrder(), null).order_code).toBe(
      "NL20261220-ABC123"
    )
    expect(
      buildOrderStatusResult(baseOrder({ metadata: null }), null).order_code
    ).toBe("")
  })

  it("訂單總計用 subtotal，不是 total（total 是 0 時仍回 1660）", () => {
    const result = buildOrderStatusResult(baseOrder(), null)

    expect(result.total).toBe(1660)
  })

  it("付款狀態取第一個 payment_collection 的 status；沒有時是 not_paid", () => {
    expect(buildOrderStatusResult(baseOrder(), null).payment_status).toBe(
      "captured"
    )
    expect(
      buildOrderStatusResult(
        baseOrder({ payment_collections: [] }),
        null
      ).payment_status
    ).toBe("not_paid")
  })

  it("有物流單時帶出取貨門市、物流編號、物流狀態與進度", () => {
    const result = buildOrderStatusResult(baseOrder(), {
      semantic_stage: "arrived",
      last_status_at: "2026-12-20T03:00:00.000Z",
      cvs_payment_no: "D8839867",
      cvs_validation_no: "6712",
      receiver_store_name: "測試門市",
    })

    expect(result.pickup_store_name).toBe("測試門市")
    expect(result.logistics_number).toBe("D88398676712")
    expect(result.logistics_status).toBe("已到店（已出貨）")
    expect(result.progress.active_index).toBe(2)
  })

  it("沒有物流單（宅配）時物流欄位都是 null，並使用宅配階段標籤", () => {
    const result = buildOrderStatusResult(baseOrder(), null)

    expect(result.pickup_store_name).toBeNull()
    expect(result.logistics_number).toBeNull()
    expect(result.logistics_status).toBeNull()
    expect(result.progress.stage_labels).toEqual([
      "下達訂單",
      "正在處理",
      "已出貨",
      "已送達",
    ])
  })

  it("商品只帶名稱、規格、縮圖、數量、單價", () => {
    const result = buildOrderStatusResult(baseOrder(), null)

    expect(result.items).toEqual([
      {
        title: "測試商品",
        variant_title: "M",
        thumbnail: null,
        quantity: 2,
        unit_price: 790,
      },
    ])
  })

  it("回傳內容不含 Email", () => {
    const result = buildOrderStatusResult(baseOrder(), null)

    expect(JSON.stringify(result)).not.toContain("test@example.com")
  })
})
