import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { revokeMcpConnectionWorkflow } from "../../../../../../workflows/neverland-mcp/revoke-mcp-connection"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  try {
    await revokeMcpConnectionWorkflow(req.scope).run({
      input: {
        connection_id: req.params.id,
        user_id: req.auth_context.actor_id,
      },
    })

    res.json({ id: req.params.id, revoked: true })
  } catch (error) {
    if (error instanceof MedusaError) {
      res.status(400).json({ message: error.message })
      return
    }

    throw error
  }
}
