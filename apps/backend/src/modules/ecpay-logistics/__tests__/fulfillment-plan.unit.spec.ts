import {
  alignmentTarget,
  fulfillmentsToDeliver,
  fulfillmentsToShip,
  itemsLeftToFulfill,
} from "../lib/fulfillment-plan"
import type { OrderForAlignment } from "../lib/fulfillment-plan"

const order = (overrides: Partial<OrderForAlignment> = {}): OrderForAlignment => ({
  status: "pending",
  items: [{ id: "item_1", quantity: 2, fulfilled_quantity: 0 }],
  fulfillments: [],
  ...overrides,
})

const fulfillment = (
  overrides: Partial<OrderForAlignment["fulfillments"][number]> = {}
): OrderForAlignment["fulfillments"][number] => ({
  id: "ful_1",
  shipped_at: null,
  delivered_at: null,
  canceled_at: null,
  items: [{ line_item_id: "item_1", quantity: 2 }],
  ...overrides,
})

describe("alignmentTarget", () => {
  it("包裹交給超商後要標記寄出，取貨後再標記送達", () => {
    expect(alignmentTarget("shipped")).toEqual({ ship: true, deliver: false })
    expect(alignmentTarget("arrived")).toEqual({ ship: true, deliver: false })
    expect(alignmentTarget("picked_up")).toEqual({ ship: true, deliver: true })
  })

  it("還沒寄出或退回時什麼都不做", () => {
    expect(alignmentTarget(null)).toEqual({ ship: false, deliver: false })
    expect(alignmentTarget("delivery_failed")).toEqual({
      ship: false,
      deliver: false,
    })
  })
})

describe("itemsLeftToFulfill", () => {
  it("只列還沒建立出貨的數量", () => {
    expect(
      itemsLeftToFulfill(
        order({
          items: [
            { id: "item_1", quantity: 2, fulfilled_quantity: 0 },
            { id: "item_2", quantity: 3, fulfilled_quantity: 1 },
            { id: "item_3", quantity: 1, fulfilled_quantity: 1 },
          ],
        })
      )
    ).toEqual([
      { id: "item_1", quantity: 2 },
      { id: "item_2", quantity: 2 },
    ])
  })
})

describe("fulfillmentsToShip", () => {
  it("還沒標記寄出的出貨，連同商品", () => {
    expect(fulfillmentsToShip(order({ fulfillments: [fulfillment()] }))).toEqual([
      { id: "ful_1", items: [{ id: "item_1", quantity: 2 }] },
    ])
  })

  it("已經手動標記寄出、直接標記送達、或已取消的不動", () => {
    expect(
      fulfillmentsToShip(
        order({
          fulfillments: [
            fulfillment({ id: "ful_1", shipped_at: "2026-12-20T00:00:00Z" }),
            fulfillment({ id: "ful_2", canceled_at: "2026-12-20T00:00:00Z" }),
            fulfillment({ id: "ful_3", delivered_at: "2026-12-21T00:00:00Z" }),
          ],
        })
      )
    ).toEqual([])
  })
})

describe("fulfillmentsToDeliver", () => {
  it("已寄出、還沒送達的才標記送達", () => {
    expect(
      fulfillmentsToDeliver(
        order({
          fulfillments: [
            fulfillment({ id: "ful_1", shipped_at: "2026-12-20T00:00:00Z" }),
            fulfillment({ id: "ful_2" }),
            fulfillment({
              id: "ful_3",
              shipped_at: "2026-12-20T00:00:00Z",
              delivered_at: "2026-12-21T00:00:00Z",
            }),
            fulfillment({
              id: "ful_4",
              shipped_at: "2026-12-20T00:00:00Z",
              canceled_at: "2026-12-21T00:00:00Z",
            }),
          ],
        })
      )
    ).toEqual(["ful_1"])
  })
})
