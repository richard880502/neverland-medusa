import {
  isPreorderLine,
  loadPreorderLineItemIds,
  loadPreorderVariantIds,
} from "../preorder"

type GraphArgs = { entity: string; fields: string[]; filters: Record<string, unknown> }

const createQuery = (data: Record<string, unknown[]>) => {
  const graph = jest.fn(async (args: GraphArgs) => ({ data: data[args.entity] ?? [] }))
  return { graph } as unknown as Parameters<typeof loadPreorderVariantIds>[0] & {
    graph: typeof graph
  }
}

describe("loadPreorderVariantIds", () => {
  it("does not query when there are no variant ids", async () => {
    const query = createQuery({})

    expect(await loadPreorderVariantIds(query, [null, undefined, ""])).toEqual(new Set())
    expect(query.graph).not.toHaveBeenCalled()
  })

  it("returns only variants that allow backorders, querying each id once", async () => {
    const query = createQuery({
      variant: [
        { id: "var_pre", allow_backorder: true },
        { id: "var_stock", allow_backorder: false },
        { id: "var_unset", allow_backorder: null },
      ],
    })

    const ids = await loadPreorderVariantIds(query, [
      "var_pre",
      "var_stock",
      "var_pre",
      null,
      "var_unset",
    ])

    expect(ids).toEqual(new Set(["var_pre"]))
    expect(query.graph).toHaveBeenCalledTimes(1)
    expect(query.graph.mock.calls[0][0].filters).toEqual({
      id: ["var_pre", "var_stock", "var_unset"],
    })
  })
})

describe("isPreorderLine", () => {
  const preorder = new Set(["var_pre"])

  it("matches lines whose variant is pre-order", () => {
    expect(isPreorderLine({ variant_id: "var_pre" }, preorder)).toBe(true)
    expect(isPreorderLine({ variant_id: "var_stock" }, preorder)).toBe(false)
  })

  it("treats lines without a variant as regular items", () => {
    expect(isPreorderLine({ variant_id: null }, preorder)).toBe(false)
    expect(isPreorderLine({}, preorder)).toBe(false)
  })
})

describe("loadPreorderLineItemIds", () => {
  it("returns the ids of the order's pre-order line items", async () => {
    const query = createQuery({
      order: [
        {
          id: "order_1",
          items: [
            { id: "item_shao", variant_id: "var_pre" },
            { id: "item_tee", variant_id: "var_stock" },
            { id: "item_custom", variant_id: null },
          ],
        },
      ],
      variant: [
        { id: "var_pre", allow_backorder: true },
        { id: "var_stock", allow_backorder: false },
      ],
    })
    const container = { resolve: jest.fn(() => query) } as never

    expect(await loadPreorderLineItemIds(container, "order_1")).toEqual(["item_shao"])
    expect(query.graph.mock.calls[0][0]).toMatchObject({
      entity: "order",
      filters: { id: "order_1" },
    })
  })

  it("returns an empty list when the order is not found", async () => {
    const query = createQuery({})
    const container = { resolve: jest.fn(() => query) } as never

    expect(await loadPreorderLineItemIds(container, "missing")).toEqual([])
  })
})
