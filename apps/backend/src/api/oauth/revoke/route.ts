/**
 * RFC 7009 token revocation。公開端點，永遠回 200——見
 * revokeMcpTokenWorkflow 的說明。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { revokeMcpTokenWorkflow } from "../../../workflows/neverland-mcp/revoke-mcp-token"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as { token?: string }

  if (body.token) {
    await revokeMcpTokenWorkflow(req.scope).run({
      input: { token: body.token },
    })
  }

  res.status(200).json({})
}
