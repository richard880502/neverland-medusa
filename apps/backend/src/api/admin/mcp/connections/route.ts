/**
 * 設定頁列出目前登入使用者自己的 MCP 連線——只回傳
 * req.auth_context.actor_id 這個使用者的，不能看到別人的連線。
 */
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { NEVERLAND_MCP } from "../../../../modules/neverland-mcp"
import type NeverlandMcpModuleService from "../../../../modules/neverland-mcp/service"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const service =
    req.scope.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

  const connections = await service.listMcpConnections(
    { user_id: req.auth_context.actor_id },
    { order: { created_at: "DESC" } }
  )

  res.json({
    connections: connections.map((connection) => ({
      id: connection.id,
      client_name: connection.client_name,
      client_type: connection.client_type,
      scopes: connection.scopes,
      last_used_at: connection.last_used_at,
      revoked_at: connection.revoked_at,
      created_at: connection.created_at,
    })),
  })
}
