import { useQuery } from "@tanstack/react-query"

import { sdk } from "../../../lib/sdk"

/**
 * MCP 網址一定要從這個已經公開、不需要登入的 discovery 端點拿，不能用
 * `window.location.origin`——那正是 lib/audience.ts 裡明講過的「用瀏覽器
 * 當下的 host 重算」這一類作法，跟這個功能刻意避開的那個坑（sibling
 * 專案的 audience 在不同階段各自重算、邊緣節點 host 不一致就悄悄兌不起來）
 * 是同一個風險。/.well-known/oauth-protected-resource 回的 resource 欄位
 * 才是 OAuth／/mcp 全程唯一信任的那個值。
 */
export function useMcpUrl() {
  return useQuery({
    queryKey: ["mcp-protected-resource-metadata"],
    queryFn: () =>
      sdk.client.fetch<{ resource: string }>(
        "/.well-known/oauth-protected-resource"
      ),
    staleTime: 5 * 60 * 1000,
  })
}
