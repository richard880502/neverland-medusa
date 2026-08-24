import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import { hashToken } from "../../modules/neverland-mcp/lib/tokens"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type RevokeMcpTokenInput = {
  token: string
}

/**
 * RFC 7009：呼叫端不會（也不需要）說明這是 access token 還是 refresh
 * token，兩張表都查一次，撤銷匹配到的那個。查不到也一律當作成功——
 * 標準規定 revoke 對未知 token 也要回 200，不能讓呼叫端藉此探測 token
 * 是否存在過。
 */
const revokeMcpTokenStep = createStep(
  "revoke-mcp-token",
  async (input: RevokeMcpTokenInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const tokenHash = hashToken(input.token)
    const now = new Date()

    const [accessToken] = await service.listMcpAccessTokens({
      token_hash: tokenHash,
    })

    if (accessToken) {
      await service.updateMcpAccessTokens({
        selector: { id: accessToken.id },
        data: { revoked_at: now },
      })
    }

    const [refreshToken] = await service.listMcpRefreshTokens({
      token_hash: tokenHash,
    })

    if (refreshToken) {
      await service.updateMcpRefreshTokens({
        selector: { id: refreshToken.id },
        data: { revoked_at: now },
      })
    }

    return new StepResponse({ revoked: Boolean(accessToken ?? refreshToken) })
  }
)

export const revokeMcpTokenWorkflow = createWorkflow(
  "revoke-mcp-token",
  (input: RevokeMcpTokenInput) => {
    const result = revokeMcpTokenStep(input)
    return new WorkflowResponse(result)
  }
)
