import { planStockSync } from "../lib/plan-stock-sync"

const item = (overrides: Partial<Parameters<typeof planStockSync>[1][number]> = {}) => ({
  sku: "SKU-A",
  inventoryItemId: "i_1",
  locationId: "loc_tw",
  stockedQuantity: 3,
  reservedQuantity: 1,
  ...overrides,
})

describe("planStockSync", () => {
  it("subtracts orders not yet synced to ERP and adds Medusa reservations", () => {
    const result = planStockSync(
      [{ sku: "SKU-A", warehouse: 5 }],
      [item()],
      new Map([["SKU-A", 2]])
    )
    expect(result[0]).toMatchObject({ availableQuantity: 3, stockedQuantity: 4 })
  })

  it("covers shipped-but-failed ERP sync orders with the same subtraction", () => {
    const result = planStockSync(
      [{ sku: "SKU-A", warehouse: 1 }],
      [item({ stockedQuantity: 2, reservedQuantity: 0 })],
      { "SKU-A": 1 }
    )
    expect(result[0].stockedQuantity).toBe(0)
  })

  it("accepts kit components already expanded into ERP SKUs", () => {
    const result = planStockSync(
      [{ sku: "JACKET-S", warehouse: 4 }, { sku: "PANTS-S", warehouse: 3 }],
      [
        item({ sku: "JACKET-S", inventoryItemId: "j", stockedQuantity: 4, reservedQuantity: 0 }),
        item({ sku: "PANTS-S", inventoryItemId: "p", stockedQuantity: 3, reservedQuantity: 0 }),
      ],
      new Map([["JACKET-S", 1], ["PANTS-S", 1]])
    )
    expect(result.map((row) => [row.sku, row.stockedQuantity])).toEqual([
      ["JACKET-S", 3],
      ["PANTS-S", 2],
    ])
  })

  it("clamps negative ERP inventory to zero", () => {
    expect(planStockSync(
      [{ sku: "SKU-A", warehouse: -3 }],
      [item({ stockedQuantity: 3, reservedQuantity: 2 })],
      {}
    )[0].stockedQuantity).toBe(2)
  })

  it("does not touch SKUs missing from ERP", () => {
    expect(planStockSync([], [item()], {})).toEqual([])
  })

  it("omits unchanged inventory levels", () => {
    expect(planStockSync(
      [{ sku: "SKU-A", warehouse: 2 }],
      [item({ stockedQuantity: 3, reservedQuantity: 1 })],
      {}
    )).toEqual([])
  })
})
