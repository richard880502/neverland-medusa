/**
 * MCP client（ChatGPT/Claude 這類）用這個 endpoint 找到 /mcp 對應的
 * OAuth authorization server。公開端點，不需要驗證。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { MCP_AUDIENCE, MCP_ISSUER } from "../../../modules/neverland-mcp/lib/audience"
import { ALL_SCOPES } from "../../../modules/neverland-mcp/lib/scopes"

export const GET = async (
  _req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  res.json({
    resource: MCP_AUDIENCE,
    authorization_servers: [MCP_ISSUER],
    scopes_supported: ALL_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "Neverland Medusa MCP",
  })
}
