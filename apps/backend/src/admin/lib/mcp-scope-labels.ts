/**
 * MCP OAuth scope 的中文說明，給 consent 頁跟連線列表頁共用。這裡刻意
 * 手動維護一份對照表，不從後端 `src/modules/neverland-mcp/lib/scopes.ts`
 * import——consent 頁是獨立的 Vite bundle，跟後端不是同一個打包目標
 * （見 mcp-authorize/[requestId]/page.tsx 的說明），沒辦法跨界 import。
 *
 * 找不到對照的 scope 直接顯示原始字串，不會整頁壞掉——之後後端加新
 * scope 忘記同步補這裡，使用者還是看得到（雖然沒有中文說明），不會是
 * 空白或錯誤畫面。
 */
export const MCP_SCOPE_LABELS: Record<string, string> = {
  "products:read": "查看商品",
  "orders:read": "查看訂單",
  "inventory:read": "查看庫存",
  "products:create": "建立商品草稿",
  "products:update": "更新商品資料",
  "products:batch": "批次建立／更新商品",
  "products:publish": "上架商品（公開販售）",
  "prices:write": "修改商品價格",
  "inventory:write": "修改庫存數量",
  "media:write": "上傳／附加商品圖片",
  "orders:update": "修改訂單資料",
  "orders:fulfill": "建立訂單出貨",
  "orders:cancel": "取消訂單",
  "orders:refund": "退款",
}

export function getMcpScopeLabel(scope: string): string {
  return MCP_SCOPE_LABELS[scope] ?? scope
}
