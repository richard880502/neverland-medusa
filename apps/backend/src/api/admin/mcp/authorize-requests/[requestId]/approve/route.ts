/**
 * consent 頁按下 Allow 之後呼叫。`/admin` 前綴已經自動驗證，
 * req.auth_context.actor_id 就是登入中的後台使用者 id——這是這個功能
 * 唯一能安全信任「使用者是誰」的地方（`/oauth/authorize` 那個公開端點
 * 完全不知道使用者身分)。
 */
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { approveMcpAuthorizationRequestWorkflow } from "../../../../../../workflows/neverland-mcp/approve-mcp-authorization-request"

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as { granted_scopes?: string[] }

  try {
    const { result } = await approveMcpAuthorizationRequestWorkflow(
      req.scope
    ).run({
      input: {
        request_id: req.params.requestId,
        user_id: req.auth_context.actor_id,
        granted_scopes: body.granted_scopes ?? [],
        user_agent: req.headers["user-agent"],
      },
    })

    const url = new URL(result.redirect_uri)
    url.searchParams.set("code", result.code)
    if (result.state) {
      url.searchParams.set("state", result.state)
    }

    res.json({ redirect_uri: url.toString() })
  } catch (error) {
    if (error instanceof MedusaError) {
      res.status(400).json({ message: error.message })
      return
    }

    throw error
  }
}
