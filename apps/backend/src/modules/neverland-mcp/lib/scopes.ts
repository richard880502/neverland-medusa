/**
 * Scope 目錄。issue #1 分 5 個 phase，這裡照已經實作的 phase 逐步擴充：
 * Phase 1+2 只有唯讀 + 商品批次 draft；這輪加上 Phase 3（商品發布／價格／
 * 庫存／圖片寫入）跟 Phase 4（訂單寫入）。刻意不列 issue 提到但沒有任何
 * 工具真的用到的 scope（例如 customers:read、sales:read）——在 discovery
 * 文件的 scopes_supported 裡列出「沒有工具會用到」的 scope 會誤導使用者。
 */
export const READ_SCOPES = [
  "products:read",
  "orders:read",
  "inventory:read",
] as const

export const PRODUCT_WRITE_SCOPES = [
  "products:create",
  "products:update",
  "products:batch",
  "products:publish",
  "prices:write",
  "inventory:write",
  "media:write",
] as const

export const ORDER_WRITE_SCOPES = [
  "orders:update",
  "orders:fulfill",
  "orders:cancel",
  "orders:refund",
] as const

export const WRITE_SCOPES = [
  ...PRODUCT_WRITE_SCOPES,
  ...ORDER_WRITE_SCOPES,
] as const

export const ALL_SCOPES = [...READ_SCOPES, ...WRITE_SCOPES] as const

export type McpScope = (typeof ALL_SCOPES)[number]

/**
 * 第一次 Connect 預設只授權唯讀 scope（issue 的 acceptance criteria：
 * 「預設 connection 為 read-only」）。寫入類 scope 一律要使用者在 consent
 * 畫面主動勾選——包含這輪新增的 products:publish／orders:refund 等高風險
 * scope，這條規則本來就涵蓋任何非 :read 結尾的 scope，不需要額外處理。
 */
export const DEFAULT_GRANTED_SCOPES: readonly McpScope[] = READ_SCOPES

export function isKnownScope(value: string): value is McpScope {
  return (ALL_SCOPES as readonly string[]).includes(value)
}

/**
 * 每個 MCP 工具需要的 scope。/mcp 的 dispatch 在呼叫任何工具 handler
 * 之前，統一在這裡查一次要求的 scope 是不是這條連線的 scopes 的子集——
 * 不要讓每個工具各自散寫一次判斷，之後漏改會漏掉檢查。
 */
export const TOOL_SCOPES: Record<string, readonly McpScope[]> = {
  search_products: ["products:read"],
  get_product: ["products:read"],
  get_product_variants: ["products:read"],
  get_product_prices: ["products:read"],
  get_product_inventory: ["products:read", "inventory:read"],
  list_product_collections: ["products:read"],
  list_product_categories: ["products:read"],
  list_sales_channels: ["products:read"],
  search_orders: ["orders:read"],
  get_order: ["orders:read"],
  get_order_items: ["orders:read"],
  get_order_payment_status: ["orders:read"],
  get_order_fulfillment_status: ["orders:read"],
  get_order_customer: ["orders:read"],
  list_recent_orders: ["orders:read"],
  list_unfulfilled_orders: ["orders:read"],
  list_cancelled_orders: ["orders:read"],
  list_refunded_orders: ["orders:read"],
  prepare_product_batch: ["products:read"],
  commit_product_batch: ["products:batch"],
  publish_products: ["products:publish"],
  update_product_prices: ["prices:write"],
  update_inventory_levels: ["inventory:write"],
  attach_product_media: ["media:write"],
  update_order_metadata: ["orders:update"],
  create_fulfillment: ["orders:fulfill"],
  create_shipment: ["orders:fulfill"],
  cancel_order: ["orders:cancel"],
  create_refund: ["orders:refund"],
}

export function hasRequiredScopes(
  grantedScopes: readonly string[],
  toolName: string
): boolean {
  const required = TOOL_SCOPES[toolName]

  if (!required) {
    return false
  }

  const granted = new Set(grantedScopes)
  return required.every((scope) => granted.has(scope))
}
