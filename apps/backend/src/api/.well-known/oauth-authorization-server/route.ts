/**
 * RFC 8414：OAuth 2.1 authorization server metadata。公開端點。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { MCP_ISSUER } from "../../../modules/neverland-mcp/lib/audience"
import { ALL_SCOPES } from "../../../modules/neverland-mcp/lib/scopes"

export const GET = async (
  _req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  res.json({
    issuer: MCP_ISSUER,
    authorization_endpoint: `${MCP_ISSUER}/oauth/authorize`,
    token_endpoint: `${MCP_ISSUER}/oauth/token`,
    revocation_endpoint: `${MCP_ISSUER}/oauth/revoke`,
    registration_endpoint: `${MCP_ISSUER}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ALL_SCOPES,
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: false,
  })
}
