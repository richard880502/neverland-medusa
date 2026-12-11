import { buildErpItems, isKit, type KitComponent } from "../lib/build-erp-items"

const SET_COMPONENTS: KitComponent[] = [
  { sku: "N202618B-S", requiredQuantity: 1, priceWeight: 3080 },
  { sku: "N202618PB-S", requiredQuantity: 1, priceWeight: 2680 },
]

function clone<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value)
  }
  return JSON.parse(JSON.stringify(value)) as T
}

describe("isKit", () => {
  it("is false when components are missing or empty", () => {
    expect(isKit("WC-1", undefined)).toBe(false)
    expect(isKit("WC-1", [])).toBe(false)
  })

  it("is true when there are two or more components", () => {
    expect(isKit("WC-3163", SET_COMPONENTS)).toBe(true)
  })

  it("is false for a single component with the same sku and requiredQuantity 1", () => {
    expect(isKit("WC-9", [{ sku: "WC-9", requiredQuantity: 1 }])).toBe(false)
  })

  it("is true for a single component with a different sku", () => {
    expect(isKit("WC-1", [{ sku: "N1", requiredQuantity: 1 }])).toBe(true)
  })

  it("is true for a single component with requiredQuantity 2", () => {
    expect(isKit("PAIR", [{ sku: "PAIR", requiredQuantity: 2 }])).toBe(true)
  })
})

describe("buildErpItems", () => {
  it("passes an ordinary variant through unchanged", () => {
    const map = new Map([["v-plain", [{ sku: "WC-9", requiredQuantity: 1 }]]])
    expect(
      buildErpItems(
        [{ variantId: "v-plain", variantSku: "WC-9", quantity: 2, unitPrice: 1200 }],
        map
      )
    ).toEqual([{ sku: "WC-9", quantity: 2, unitPrice: 1200 }])
  })

  it("passes a line with a null variantId through", () => {
    expect(
      buildErpItems(
        [{ variantId: null, variantSku: "WC-0", quantity: 1, unitPrice: 100 }],
        new Map<string, KitComponent[]>()
      )
    ).toEqual([{ sku: "WC-0", quantity: 1, unitPrice: 100 }])
  })

  it("passes a line whose variantId is not in the map through", () => {
    expect(
      buildErpItems(
        [{ variantId: "v-unknown", variantSku: "WC-0", quantity: 3, unitPrice: 100 }],
        new Map([["other", [{ sku: "X", requiredQuantity: 1 }]]])
      )
    ).toEqual([{ sku: "WC-0", quantity: 3, unitPrice: 100 }])
  })

  it("splits the Motion Track set price by priceWeight", () => {
    const map = new Map([["v-set", SET_COMPONENTS]])
    expect(
      buildErpItems(
        [{ variantId: "v-set", variantSku: "WC-3163", quantity: 1, unitPrice: 5500 }],
        map
      )
    ).toEqual([
      { sku: "N202618B-S", quantity: 1, unitPrice: 2940 },
      { sku: "N202618PB-S", quantity: 1, unitPrice: 2560 },
    ])
  })

  it("multiplies quantities for a set line of 2 and keeps unit prices", () => {
    const map = new Map([["v-set", SET_COMPONENTS]])
    expect(
      buildErpItems(
        [{ variantId: "v-set", variantSku: "WC-3163", quantity: 2, unitPrice: 5500 }],
        map
      )
    ).toEqual([
      { sku: "N202618B-S", quantity: 2, unitPrice: 2940 },
      { sku: "N202618PB-S", quantity: 2, unitPrice: 2560 },
    ])
  })

  it("falls back to an even split when a priceWeight is missing", () => {
    const map = new Map([
      [
        "v-set",
        [
          { sku: "N202618B-S", requiredQuantity: 1 },
          { sku: "N202618PB-S", requiredQuantity: 1 },
        ],
      ],
    ])
    expect(
      buildErpItems(
        [{ variantId: "v-set", variantSku: "WC-3163", quantity: 1, unitPrice: 5500 }],
        map
      )
    ).toEqual([
      { sku: "N202618B-S", quantity: 1, unitPrice: 2750 },
      { sku: "N202618PB-S", quantity: 1, unitPrice: 2750 },
    ])
  })

  it("omits unitPrice on kit components when the line has no price", () => {
    const map = new Map([["v-set", SET_COMPONENTS]])
    const items = buildErpItems(
      [{ variantId: "v-set", variantSku: "WC-3163", quantity: 1 }],
      map
    )
    expect(items).toEqual([
      { sku: "N202618B-S", quantity: 1 },
      { sku: "N202618PB-S", quantity: 1 },
    ])
    expect(items[0]).not.toHaveProperty("unitPrice")
    expect(items[1]).not.toHaveProperty("unitPrice")
  })

  it("scales quantity by requiredQuantity and splits the price by weight", () => {
    const map = new Map([
      [
        "v",
        [
          { sku: "A", requiredQuantity: 2, priceWeight: 100 },
          { sku: "B", requiredQuantity: 1, priceWeight: 300 },
        ],
      ],
    ])
    expect(
      buildErpItems(
        [{ variantId: "v", variantSku: "PAIR", quantity: 1, unitPrice: 450 }],
        map
      )
    ).toEqual([
      { sku: "A", quantity: 2, unitPrice: 90 },
      { sku: "B", quantity: 1, unitPrice: 270 },
    ])
  })

  it("expands a single component with a different sku", () => {
    const map = new Map([["v1", [{ sku: "N1", requiredQuantity: 1 }]]])
    expect(
      buildErpItems(
        [{ variantId: "v1", variantSku: "WC-1", quantity: 3, unitPrice: 900 }],
        map
      )
    ).toEqual([{ sku: "N1", quantity: 3, unitPrice: 900 }])
  })

  it("merges duplicate skus at the first position with a weighted price", () => {
    const map = new Map([
      ["v-set", SET_COMPONENTS],
      ["jacket", [{ sku: "N202618B-S", requiredQuantity: 1 }]],
    ])
    const items = buildErpItems(
      [
        { variantId: "v-set", variantSku: "WC-3163", quantity: 1, unitPrice: 5500 },
        { variantId: "jacket", variantSku: "N202618B-S", quantity: 1, unitPrice: 3080 },
      ],
      map
    )
    expect(items).toEqual([
      { sku: "N202618B-S", quantity: 2, unitPrice: 3010 },
      { sku: "N202618PB-S", quantity: 1, unitPrice: 2560 },
    ])
  })

  it("omits unitPrice when a merged entry has none", () => {
    const map = new Map([
      ["v-set", SET_COMPONENTS],
      ["jacket", [{ sku: "N202618B-S", requiredQuantity: 1 }]],
    ])
    const items = buildErpItems(
      [
        { variantId: "v-set", variantSku: "WC-3163", quantity: 1 },
        { variantId: "jacket", variantSku: "N202618B-S", quantity: 1, unitPrice: 3080 },
      ],
      map
    )
    expect(items).toEqual([
      { sku: "N202618B-S", quantity: 2 },
      { sku: "N202618PB-S", quantity: 1 },
    ])
    expect(items[0]).not.toHaveProperty("unitPrice")
  })

  it("throws when a component sku is empty", () => {
    const map = new Map([
      [
        "v-bad",
        [
          { sku: "", requiredQuantity: 1 },
          { sku: "N202618PB-S", requiredQuantity: 1 },
        ],
      ],
    ])
    expect(() =>
      buildErpItems(
        [{ variantId: "v-bad", variantSku: "WC-3163", quantity: 1, unitPrice: 5500 }],
        map
      )
    ).toThrow(/WC-3163/)
  })

  it("does not mutate its inputs", () => {
    const lines = [
      { variantId: "v-set", variantSku: "WC-3163", quantity: 2, unitPrice: 5500 },
      { variantId: "jacket", variantSku: "N202618B-S", quantity: 1, unitPrice: 3080 },
    ]
    const map = new Map([
      ["v-set", SET_COMPONENTS],
      ["jacket", [{ sku: "N202618B-S", requiredQuantity: 1 }]],
    ])
    const linesBefore = clone(lines)
    const mapBefore: Map<string, KitComponent[]> = new Map(
      Array.from(map.entries(), ([key, value]) => [
        key,
        clone(value),
      ] as [string, KitComponent[]])
    )

    buildErpItems(lines, map)

    expect(lines).toEqual(linesBefore)
    expect(Array.from(map.entries())).toEqual(Array.from(mapBefore.entries()))
  })
})
