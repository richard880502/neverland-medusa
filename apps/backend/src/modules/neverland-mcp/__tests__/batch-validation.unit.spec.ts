import {
  hashProductBatchInput,
  hasAtLeastOneAllowedPrice,
  MAX_BATCH_SIZE,
  type ProductBatchItemInput,
  type ProductBatchValidationContext,
  type ProductBatchVariantInput,
  validateProductBatch,
} from "../lib/batch-validation"

function baseContext(): ProductBatchValidationContext {
  return {
    allowedCurrencyCodes: new Set(["twd", "usd"]),
    existingCategoryIds: new Set(["cat_1"]),
    existingCollectionIds: new Set(["coll_1"]),
    existingSalesChannelIds: new Set(["sc_1"]),
    existingProductIds: new Set(["prod_1"]),
  }
}

function validVariant(
  overrides: Partial<ProductBatchVariantInput> = {}
): ProductBatchVariantInput {
  return {
    title: "Default",
    sku: "SKU-1",
    options: { Size: "M" },
    prices: [{ amount: 100, currency_code: "twd" }],
    ...overrides,
  }
}

function createItem(
  overrides: Partial<ProductBatchItemInput> = {}
): ProductBatchItemInput {
  return {
    action: "create",
    title: "測試商品",
    handle: "test-product",
    variants: [validVariant()],
    ...overrides,
  }
}

describe("validateProductBatch — 單批筆數上限", () => {
  it("超過 MAX_BATCH_SIZE 筆時整批回報錯誤", () => {
    const items = Array.from({ length: MAX_BATCH_SIZE + 1 }, (_, i) =>
      createItem({ handle: `handle-${i}`, variants: [validVariant({ sku: `SKU-${i}` })] })
    )

    const result = validateProductBatch(items, baseContext())

    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain(String(MAX_BATCH_SIZE))
  })

  it("剛好等於上限筆數時不報批次層級的錯誤", () => {
    const items = Array.from({ length: MAX_BATCH_SIZE }, (_, i) =>
      createItem({ handle: `handle-${i}`, variants: [validVariant({ sku: `SKU-${i}` })] })
    )

    const result = validateProductBatch(items, baseContext())

    expect(result.errors).toHaveLength(0)
  })
})

describe("validateProductBatch — create 規則", () => {
  it("缺少 title 時該筆回報錯誤", () => {
    const result = validateProductBatch([createItem({ title: undefined })], baseContext())

    expect(result.items[0].action).toBe("ERROR")
    expect(result.items[0].errors.some((e) => e.includes("title"))).toBe(true)
  })

  it("缺少 handle 時該筆回報錯誤", () => {
    const result = validateProductBatch([createItem({ handle: undefined })], baseContext())

    expect(result.items[0].action).toBe("ERROR")
    expect(result.items[0].errors.some((e) => e.includes("handle"))).toBe(true)
  })

  it("同一批裡兩筆用同一個 handle 都回報重複錯誤", () => {
    const items = [
      createItem({ handle: "dup", variants: [validVariant({ sku: "SKU-A" })] }),
      createItem({ handle: "dup", variants: [validVariant({ sku: "SKU-B" })] }),
    ]

    const result = validateProductBatch(items, baseContext())

    expect(result.items[1].action).toBe("ERROR")
    expect(result.items[1].errors.some((e) => e.includes("重複"))).toBe(true)
  })

  it("沒有錯誤時該筆判定為 CREATE，且計入 create_count", () => {
    const result = validateProductBatch([createItem()], baseContext())

    expect(result.items[0].action).toBe("CREATE")
    expect(result.create_count).toBe(1)
    expect(result.update_count).toBe(0)
  })
})

describe("validateProductBatch — update 規則", () => {
  it("缺少 id 時回報錯誤", () => {
    const result = validateProductBatch(
      [createItem({ action: "update", id: undefined, handle: undefined })],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("id"))).toBe(true)
  })

  it("id 不存在於現有商品時回報找不到", () => {
    const result = validateProductBatch(
      [createItem({ action: "update", id: "prod_missing", handle: undefined })],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("找不到商品"))).toBe(
      true
    )
  })

  it("id 存在且沒有其他錯誤時判定為 UPDATE", () => {
    const result = validateProductBatch(
      [createItem({ action: "update", id: "prod_1", handle: undefined })],
      baseContext()
    )

    expect(result.items[0].action).toBe("UPDATE")
    expect(result.update_count).toBe(1)
  })
})

describe("validateProductBatch — variant／SKU 規則", () => {
  it("沒有任何 variant 時回報錯誤", () => {
    const result = validateProductBatch([createItem({ variants: [] })], baseContext())

    expect(result.items[0].errors.some((e) => e.includes("variant"))).toBe(
      true
    )
  })

  it("variant 缺少 SKU 時回報錯誤", () => {
    const result = validateProductBatch(
      [createItem({ variants: [validVariant({ sku: "" })] })],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("SKU"))).toBe(true)
  })

  it("同一個商品裡兩個 variant 用同一個 SKU 回報重複", () => {
    const result = validateProductBatch(
      [
        createItem({
          variants: [validVariant({ sku: "DUP" }), validVariant({ sku: "DUP" })],
        }),
      ],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("重複"))).toBe(true)
  })

  it("跨兩筆商品用同一個 SKU 一樣算重複", () => {
    const items = [
      createItem({ handle: "a", variants: [validVariant({ sku: "SHARED" })] }),
      createItem({ handle: "b", variants: [validVariant({ sku: "SHARED" })] }),
    ]

    const result = validateProductBatch(items, baseContext())

    expect(result.items[1].errors.some((e) => e.includes("重複"))).toBe(true)
  })

  it("幣別不在商店支援清單內時回報錯誤", () => {
    const result = validateProductBatch(
      [
        createItem({
          variants: [
            validVariant({ prices: [{ amount: 100, currency_code: "eur" }] }),
          ],
        }),
      ],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("幣別"))).toBe(true)
  })

  it("價格金額是負數或非數字時回報錯誤", () => {
    const result = validateProductBatch(
      [
        createItem({
          variants: [
            validVariant({ prices: [{ amount: -1, currency_code: "twd" }] }),
          ],
        }),
      ],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("價格金額"))).toBe(
      true
    )
  })

  it("完全沒有價格時回報錯誤", () => {
    const result = validateProductBatch(
      [createItem({ variants: [validVariant({ prices: [] })] })],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("價格"))).toBe(true)
  })
})

describe("validateProductBatch — 分類／collection／sales channel 存在性", () => {
  it("category_id 不存在時回報錯誤", () => {
    const result = validateProductBatch(
      [createItem({ category_ids: ["cat_missing"] })],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("分類"))).toBe(true)
  })

  it("collection_id 不存在時回報錯誤", () => {
    const result = validateProductBatch(
      [createItem({ collection_id: "coll_missing" })],
      baseContext()
    )

    expect(result.items[0].errors.some((e) => e.includes("collection"))).toBe(
      true
    )
  })

  it("sales_channel_id 不存在時回報錯誤", () => {
    const result = validateProductBatch(
      [createItem({ sales_channel_ids: ["sc_missing"] })],
      baseContext()
    )

    expect(
      result.items[0].errors.some((e) => e.includes("sales channel"))
    ).toBe(true)
  })

  it("存在的分類／collection／sales channel 不會誤報錯誤", () => {
    const result = validateProductBatch(
      [
        createItem({
          category_ids: ["cat_1"],
          collection_id: "coll_1",
          sales_channel_ids: ["sc_1"],
        }),
      ],
      baseContext()
    )

    expect(result.items[0].errors).toHaveLength(0)
  })
})

describe("validateProductBatch — images 欄位", () => {
  it("帶 images 時警告但不擋這筆通過", () => {
    const result = validateProductBatch(
      [createItem({ images: ["https://example.com/a.png"] })],
      baseContext()
    )

    expect(result.items[0].action).toBe("CREATE")
    expect(result.items[0].warnings.some((w) => w.includes("images"))).toBe(
      true
    )
  })

  it("沒有帶 images 時不會有警告", () => {
    const result = validateProductBatch([createItem()], baseContext())

    expect(result.items[0].warnings).toHaveLength(0)
  })
})

describe("hashProductBatchInput", () => {
  it("同一份內容算出來的雜湊穩定不變", () => {
    const items = [createItem()]

    expect(hashProductBatchInput(items)).toBe(hashProductBatchInput(items))
  })

  it("內容不同時雜湊不同（偵測同一個 batch_id 被拿去帶不同內容重送）", () => {
    const a = [createItem({ handle: "a" })]
    const b = [createItem({ handle: "b" })]

    expect(hashProductBatchInput(a)).not.toBe(hashProductBatchInput(b))
  })
})

describe("hasAtLeastOneAllowedPrice（publish_products 用的寬鬆檢查）", () => {
  const allowedCurrencyCodes = new Set(["usd", "eur"])

  it("至少一個價格幣別合法、金額合法時通過", () => {
    expect(
      hasAtLeastOneAllowedPrice(
        {
          title: "Default",
          prices: [
            { amount: 10, currency_code: "jpy" },
            { amount: 20, currency_code: "usd" },
          ],
        },
        allowedCurrencyCodes
      )
    ).toBe(true)
  })

  it("完全沒有合法幣別的價格時不通過", () => {
    expect(
      hasAtLeastOneAllowedPrice(
        { title: "Default", prices: [{ amount: 10, currency_code: "jpy" }] },
        allowedCurrencyCodes
      )
    ).toBe(false)
  })

  it("幣別合法但金額是負數時不通過", () => {
    expect(
      hasAtLeastOneAllowedPrice(
        { title: "Default", prices: [{ amount: -1, currency_code: "usd" }] },
        allowedCurrencyCodes
      )
    ).toBe(false)
  })

  it("完全沒有價格時不通過", () => {
    expect(
      hasAtLeastOneAllowedPrice(
        { title: "Default", prices: [] },
        allowedCurrencyCodes
      )
    ).toBe(false)
  })
})
