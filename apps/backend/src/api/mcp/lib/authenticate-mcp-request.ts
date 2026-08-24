import type { MedusaContainer } from "@medusajs/framework/types"

import { NEVERLAND_MCP } from "../../../modules/neverland-mcp"
import { MCP_AUDIENCE } from "../../../modules/neverland-mcp/lib/audience"
import { fromJsonArray } from "../../../modules/neverland-mcp/lib/json-array"
import { hashToken } from "../../../modules/neverland-mcp/lib/tokens"
import type NeverlandMcpModuleService from "../../../modules/neverland-mcp/service"

export type McpAuthContext = {
  userId: string
  connectionId: string
  clientId: string
  scopes: string[]
}

/**
 * /mcp 的 bearer token 驗證。audience 檢查用的是 lib/audience.ts 那個
 * import 時就算好的常數，不會在這裡用 req.headers.host 重算——這正是
 * 這個功能要避開的那個坑，完整說明見 audience.ts。
 */
export async function authenticateMcpRequest(
  container: MedusaContainer,
  authorizationHeader: string | undefined
): Promise<McpAuthContext | null> {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    return null
  }

  const token = authorizationHeader.slice("Bearer ".length).trim()
  if (!token) {
    return null
  }

  const service =
    container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

  const [accessToken] = await service.listMcpAccessTokens({
    token_hash: hashToken(token),
  })

  if (
    !accessToken ||
    accessToken.revoked_at !== null ||
    accessToken.expires_at.getTime() < Date.now() ||
    accessToken.audience !== MCP_AUDIENCE
  ) {
    return null
  }

  const connection = await service.retrieveMcpConnection(
    accessToken.connection_id
  )

  if (connection.revoked_at !== null) {
    return null
  }

  // fire-and-forget，不擋回應。連線本身的 last_used_at 也要一起更新——
  // 後台「AI Assistants / MCP」那頁顯示的是 McpConnection.last_used_at，
  // 不是 access token 的，只更新 token 那邊會讓那頁永遠顯示「尚未使用」。
  const usedAt = new Date()
  void service.updateMcpAccessTokens({
    selector: { id: accessToken.id },
    data: { last_used_at: usedAt },
  })
  void service.updateMcpConnections({
    selector: { id: connection.id },
    data: { last_used_at: usedAt },
  })

  return {
    userId: accessToken.user_id,
    connectionId: accessToken.connection_id,
    clientId: accessToken.client_id,
    scopes: fromJsonArray<string>(accessToken.scopes),
  }
}
