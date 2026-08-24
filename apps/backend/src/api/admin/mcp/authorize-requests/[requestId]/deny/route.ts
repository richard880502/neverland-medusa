import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { denyMcpAuthorizationRequestWorkflow } from "../../../../../../workflows/neverland-mcp/deny-mcp-authorization-request"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const { result } = await denyMcpAuthorizationRequestWorkflow(
    req.scope
  ).run({
    input: { request_id: req.params.requestId },
  })

  const url = new URL(result.redirect_uri)
  url.searchParams.set("error", "access_denied")
  if (result.state) {
    url.searchParams.set("state", result.state)
  }

  res.json({ redirect_uri: url.toString() })
}
