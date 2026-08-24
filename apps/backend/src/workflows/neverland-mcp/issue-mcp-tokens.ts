import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import { MCP_AUDIENCE } from "../../modules/neverland-mcp/lib/audience"
import { fromJsonArray, toJsonArray } from "../../modules/neverland-mcp/lib/json-array"
import {
  generateOpaqueToken,
  hashToken,
  verifyPkceS256,
} from "../../modules/neverland-mcp/lib/tokens"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000

export type IssueMcpTokensInput =
  | {
      grant_type: "authorization_code"
      code: string
      redirect_uri: string
      code_verifier: string
      client_id: string
    }
  | {
      grant_type: "refresh_token"
      refresh_token: string
      client_id: string
    }

export type IssueMcpTokensResult = {
  access_token: string
  token_type: "Bearer"
  expires_in: number
  refresh_token: string
  scope: string
}

/**
 * /oauth/token 的核心邏輯，兩種 grant type 共用一個 step——都是「驗證一個
 * 憑證、核發一組新的 access+refresh token」，拆成兩個 workflow 反而會
 * 重複核發 token 那段。
 */
const issueMcpTokensStep = createStep(
  "issue-mcp-tokens",
  async (input: IssueMcpTokensInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    let connectionId: string
    let userId: string
    let scopes: string[]

    if (input.grant_type === "authorization_code") {
      const [authCode] = await service.listMcpAuthorizationCodes({
        code_hash: hashToken(input.code),
      })

      if (!authCode) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "invalid_grant")
      }

      // 消費一次性的 code：用「selector 帶 used_at:null」的條件更新擋掉
      // 同一個 code 被重送兩次的 race——第二次呼叫時這個 selector 已經
      // 匹配不到任何列，updateMcpAuthorizationCodes 會因為找不到符合的
      // 紀錄而丟錯，等同拒絕第二次消費。
      if (
        authCode.used_at !== null ||
        authCode.expires_at.getTime() < Date.now() ||
        authCode.client_id !== input.client_id ||
        authCode.redirect_uri !== input.redirect_uri
      ) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "invalid_grant")
      }

      if (!verifyPkceS256(input.code_verifier, authCode.code_challenge)) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "invalid_grant")
      }

      await service.updateMcpAuthorizationCodes({
        selector: { id: authCode.id, used_at: null },
        data: { used_at: new Date() },
      })

      connectionId = authCode.connection_id
      userId = authCode.user_id
      scopes = fromJsonArray<string>(authCode.scopes)
    } else {
      const [refreshToken] = await service.listMcpRefreshTokens({
        token_hash: hashToken(input.refresh_token),
      })

      if (
        !refreshToken ||
        refreshToken.revoked_at !== null ||
        refreshToken.rotated_at !== null ||
        refreshToken.expires_at.getTime() < Date.now() ||
        refreshToken.client_id !== input.client_id
      ) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "invalid_grant")
      }

      await service.updateMcpRefreshTokens({
        selector: { id: refreshToken.id, rotated_at: null },
        data: { rotated_at: new Date() },
      })

      connectionId = refreshToken.connection_id
      scopes = fromJsonArray<string>(refreshToken.scopes)

      const connection = await service.retrieveMcpConnection(connectionId)
      userId = connection.user_id
    }

    const connection = await service.retrieveMcpConnection(connectionId)
    if (connection.revoked_at !== null) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "invalid_grant")
    }

    const accessToken = generateOpaqueToken()
    const refreshToken = generateOpaqueToken()

    await service.createMcpAccessTokens([
      {
        token_hash: hashToken(accessToken),
        user_id: userId,
        connection_id: connectionId,
        client_id: input.client_id,
        audience: MCP_AUDIENCE,
        scopes: toJsonArray(scopes),
        expires_at: new Date(Date.now() + ACCESS_TOKEN_TTL_MS),
      },
    ])

    await service.createMcpRefreshTokens([
      {
        token_hash: hashToken(refreshToken),
        connection_id: connectionId,
        client_id: input.client_id,
        scopes: toJsonArray(scopes),
        expires_at: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    ])

    const result: IssueMcpTokensResult = {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      refresh_token: refreshToken,
      scope: scopes.join(" "),
    }

    return new StepResponse(result)
  }
)

export const issueMcpTokensWorkflow = createWorkflow(
  "issue-mcp-tokens",
  (input: IssueMcpTokensInput) => {
    const result = issueMcpTokensStep(input)
    return new WorkflowResponse(result)
  }
)
