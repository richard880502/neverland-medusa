import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import { inferMcpClientType } from "../../modules/neverland-mcp/lib/client-type"
import { toJsonArray } from "../../modules/neverland-mcp/lib/json-array"
import { generateOpaqueToken, hashToken } from "../../modules/neverland-mcp/lib/tokens"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

const AUTHORIZATION_CODE_TTL_MS = 5 * 60 * 1000

export type ApproveMcpAuthorizationRequestInput = {
  request_id: string
  user_id: string
  granted_scopes: string[]
  user_agent?: string
}

export type ApproveMcpAuthorizationRequestResult = {
  redirect_uri: string
  code: string
  state: string | null
}

/**
 * 使用者在後台 consent 畫面按下 Allow 之後跑的流程：建立（或沿用）連線、
 * 發一組 authorization code（只存雜湊），把 pending request 標記成已消費。
 *
 * 呼叫端（src/api/admin/mcp/authorize-requests/[requestId]/approve/route.ts）
 * 是 `/admin` 底下的路由，`req.auth_context.actor_id` 已經是驗證過的登入
 * 使用者 id，這裡不用再驗證身分，只需要驗證這筆 request 本身還有效。
 */
const approveMcpAuthorizationRequestStep = createStep(
  "approve-mcp-authorization-request",
  async (input: ApproveMcpAuthorizationRequestInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const request = await service.retrieveMcpAuthorizationRequest(
      input.request_id
    )

    if (request.status !== "pending") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "這個授權請求已經處理過，或已經過期"
      )
    }

    if (request.expires_at.getTime() < Date.now()) {
      await service.updateMcpAuthorizationRequests({
        selector: { id: request.id },
        data: { status: "expired" },
      })
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "這個授權請求已經過期，請重新連線"
      )
    }

    const [client] = await service.listMcpClients({
      client_id: request.client_id,
    })

    if (!client) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "找不到對應的 client")
    }

    const [connection] = await service.createMcpConnections([
      {
        user_id: input.user_id,
        client_id: request.client_id,
        client_name: client.client_name,
        client_type: inferMcpClientType(client.client_name),
        scopes: toJsonArray(input.granted_scopes),
        user_agent: input.user_agent ?? null,
      },
    ])

    const code = generateOpaqueToken()

    await service.createMcpAuthorizationCodes([
      {
        code_hash: hashToken(code),
        user_id: input.user_id,
        connection_id: connection.id,
        client_id: request.client_id,
        redirect_uri: request.redirect_uri,
        code_challenge: request.code_challenge,
        scopes: toJsonArray(input.granted_scopes),
        resource: request.resource,
        expires_at: new Date(Date.now() + AUTHORIZATION_CODE_TTL_MS),
      },
    ])

    await service.updateMcpAuthorizationRequests({
      selector: { id: request.id },
      data: { status: "approved", consumed_at: new Date() },
    })

    const result: ApproveMcpAuthorizationRequestResult = {
      redirect_uri: request.redirect_uri,
      code,
      state: request.state,
    }

    return new StepResponse(result)
  }
)

export const approveMcpAuthorizationRequestWorkflow = createWorkflow(
  "approve-mcp-authorization-request",
  (input: ApproveMcpAuthorizationRequestInput) => {
    const result = approveMcpAuthorizationRequestStep(input)
    return new WorkflowResponse(result)
  }
)
