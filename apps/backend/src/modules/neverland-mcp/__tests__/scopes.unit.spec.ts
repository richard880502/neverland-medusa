import {
  ALL_SCOPES,
  DEFAULT_GRANTED_SCOPES,
  hasRequiredScopes,
  isKnownScope,
  ORDER_WRITE_SCOPES,
  PRODUCT_WRITE_SCOPES,
  READ_SCOPES,
  TOOL_SCOPES,
} from "../lib/scopes"

describe("isKnownScope", () => {
  it("認得目前清單裡的每一個 scope", () => {
    for (const scope of ALL_SCOPES) {
      expect(isKnownScope(scope)).toBe(true)
    }
  })

  it("不認得清單外的字串", () => {
    // customers:read／sales:read 是 issue 裡提過、但目前沒有任何工具會用到
    // 的 scope，刻意不列進目錄——跟這個檔案「只列真的有工具在用」的慣例
    // 一致。
    expect(isKnownScope("customers:read")).toBe(false)
    expect(isKnownScope("not_a_scope")).toBe(false)
  })
})

describe("DEFAULT_GRANTED_SCOPES", () => {
  it("預設只有唯讀 scope，不含任何寫入類 scope（包含 Phase 3/4 新增的高風險 scope）", () => {
    expect(DEFAULT_GRANTED_SCOPES).toEqual(READ_SCOPES)
    for (const scope of DEFAULT_GRANTED_SCOPES) {
      expect(scope.endsWith(":read")).toBe(true)
    }
    for (const scope of [...PRODUCT_WRITE_SCOPES, ...ORDER_WRITE_SCOPES]) {
      expect((DEFAULT_GRANTED_SCOPES as readonly string[]).includes(scope)).toBe(
        false
      )
    }
  })
})

describe("hasRequiredScopes", () => {
  it("擁有工具要求的所有 scope 時通過", () => {
    expect(hasRequiredScopes(["products:read"], "search_products")).toBe(true)
  })

  it("缺任何一個要求的 scope 就不通過", () => {
    expect(hasRequiredScopes(["products:read"], "get_product_inventory")).toBe(
      false
    )
    expect(
      hasRequiredScopes(
        ["products:read", "inventory:read"],
        "get_product_inventory"
      )
    ).toBe(true)
  })

  it("多給不相關的 scope 不影響判斷結果", () => {
    expect(
      hasRequiredScopes(["products:read", "orders:read"], "search_products")
    ).toBe(true)
  })

  it("未知的工具名稱一律視為不通過", () => {
    expect(hasRequiredScopes(["products:read"], "publish_product")).toBe(
      false
    )
  })

  it("沒有任何 scope 時對任何工具都不通過", () => {
    expect(hasRequiredScopes([], "search_products")).toBe(false)
  })

  it("TOOL_SCOPES 裡的每個工具都對應到已知的 scope", () => {
    for (const scopes of Object.values(TOOL_SCOPES)) {
      for (const scope of scopes) {
        expect(isKnownScope(scope)).toBe(true)
      }
    }
  })

  it("Phase 3 商品寫入工具各自對到正確的高風險 scope", () => {
    expect(hasRequiredScopes(["products:publish"], "publish_products")).toBe(
      true
    )
    expect(hasRequiredScopes(["products:read"], "publish_products")).toBe(
      false
    )
    expect(
      hasRequiredScopes(["prices:write"], "update_product_prices")
    ).toBe(true)
    expect(
      hasRequiredScopes(["inventory:write"], "update_inventory_levels")
    ).toBe(true)
    expect(hasRequiredScopes(["media:write"], "attach_product_media")).toBe(
      true
    )
  })

  it("Phase 4 訂單寫入工具各自對到正確的高風險 scope", () => {
    expect(
      hasRequiredScopes(["orders:update"], "update_order_metadata")
    ).toBe(true)
    expect(hasRequiredScopes(["orders:fulfill"], "create_fulfillment")).toBe(
      true
    )
    expect(hasRequiredScopes(["orders:fulfill"], "create_shipment")).toBe(
      true
    )
    expect(hasRequiredScopes(["orders:cancel"], "cancel_order")).toBe(true)
    expect(hasRequiredScopes(["orders:refund"], "create_refund")).toBe(true)
    // orders:read 不能拿來呼叫任何訂單寫入工具
    expect(hasRequiredScopes(["orders:read"], "cancel_order")).toBe(false)
    expect(hasRequiredScopes(["orders:read"], "create_refund")).toBe(false)
  })
})
