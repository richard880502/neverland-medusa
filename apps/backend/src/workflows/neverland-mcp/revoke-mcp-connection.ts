import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type RevokeMcpConnectionInput = {
  connection_id: string
  user_id: string
}

/**
 * 撤銷連線：標記 connection 本身，並把它底下所有還沒過期的 access／
 * refresh token 一併撤銷——否則撤銷後舊 token 在自己的效期內還能繼續打
 * /mcp，跟 issue 的 acceptance criteria「revoke 後無法繼續使用」不符。
 *
 * user_id 由呼叫端（/admin 底下、已驗證的路由）帶入 req.auth_context.actor_id
 * 一起檢查，避免使用者撤銷別人的連線。
 */
const revokeMcpConnectionStep = createStep(
  "revoke-mcp-connection",
  async (input: RevokeMcpConnectionInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const connection = await service.retrieveMcpConnection(
      input.connection_id
    )

    if (connection.user_id !== input.user_id) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "無法撤銷不屬於自己的連線"
      )
    }

    const now = new Date()

    await service.updateMcpConnections({
      selector: { id: connection.id },
      data: { revoked_at: now },
    })

    const accessTokens = await service.listMcpAccessTokens({
      connection_id: connection.id,
      revoked_at: null,
    })

    await Promise.all(
      accessTokens.map((token) =>
        service.updateMcpAccessTokens({
          selector: { id: token.id },
          data: { revoked_at: now },
        })
      )
    )

    const refreshTokens = await service.listMcpRefreshTokens({
      connection_id: connection.id,
      revoked_at: null,
    })

    await Promise.all(
      refreshTokens.map((token) =>
        service.updateMcpRefreshTokens({
          selector: { id: token.id },
          data: { revoked_at: now },
        })
      )
    )

    return new StepResponse({ id: connection.id })
  }
)

export const revokeMcpConnectionWorkflow = createWorkflow(
  "revoke-mcp-connection",
  (input: RevokeMcpConnectionInput) => {
    const result = revokeMcpConnectionStep(input)
    return new WorkflowResponse(result)
  }
)
