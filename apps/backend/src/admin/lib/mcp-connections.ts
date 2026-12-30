/**
 * AI 助手連線列表的顯示規則。抽成純函式是為了能單元測試，畫面元件只負責
 * 排版。
 */
export interface McpConnectionView {
  id: string
  client_name: string
  client_type: string | null
  scopes: string[]
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

/** 只要有任何一個不是 `:read` 結尾的 scope 就算可寫入（跟 consent 頁同一個判斷）。 */
export function hasWriteScope(scopes: string[]): boolean {
  return scopes.some((scope) => !scope.endsWith(":read"))
}

/** 已撤銷的排最後；其他維持 API 給的順序（新的在前）。 */
export function sortMcpConnections(
  connections: McpConnectionView[]
): McpConnectionView[] {
  return [...connections].sort(
    (a, b) => Number(Boolean(a.revoked_at)) - Number(Boolean(b.revoked_at))
  )
}

export function countActiveMcpConnections(
  connections: McpConnectionView[]
): number {
  return connections.filter((connection) => !connection.revoked_at).length
}
