/**
 * client_type 的中文顯示標籤，純粹是輔助資訊（見後端
 * src/modules/neverland-mcp/lib/client-type.ts 的說明：這個值是根據
 * client 自報的名稱猜的，不影響任何授權判斷）。跟 mcp-scope-labels.ts
 * 一樣不從後端 import——這個 admin bundle 是獨立的 Vite 打包目標。
 */
export const MCP_CLIENT_TYPE_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  codex: "Codex",
  claude: "Claude",
  generic_mcp: "其他 MCP 用戶端",
}

export function getMcpClientTypeLabel(clientType: string | null): string {
  if (!clientType) {
    return "其他 MCP 用戶端"
  }
  return MCP_CLIENT_TYPE_LABELS[clientType] ?? clientType
}
