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
import { isKnownScope } from "../../modules/neverland-mcp/lib/scopes"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

const REQUEST_TTL_MS = 10 * 60 * 1000

export type CreateMcpAuthorizationRequestInput = {
  client_id: string
  redirect_uri: string
  code_challenge: string
  code_challenge_method: string
  resource?: string
  requested_scopes: string[]
  state?: string
}

/**
 * /oauth/authorize 收到的請求只做最小驗證就存成一筆待處理紀錄——完整的
 * 設計理由見 models/mcp-authorization-request.ts 的說明：query string 在
 * 後台登入重新導向那一段會被 React Router 弄丟，consent 頁只能靠這筆紀錄
 * 的 id（放在網址路徑，不是 query string）回頭查完整內容。
 */
const createMcpAuthorizationRequestStep = createStep(
  "create-mcp-authorization-request",
  async (input: CreateMcpAuthorizationRequestInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const [client] = await service.listMcpClients({
      client_id: input.client_id,
    })

    if (!client) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "未知的 client_id，請先透過 /oauth/register 註冊"
      )
    }

    const redirectUris = fromJsonArray<string>(client.redirect_uris)
    if (!redirectUris.includes(input.redirect_uri)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "redirect_uri 跟這個 client 註冊時的清單不吻合"
      )
    }

    if (input.code_challenge_method !== "S256") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "只支援 PKCE S256"
      )
    }

    if (!input.code_challenge) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "缺少 code_challenge"
      )
    }

    if (input.resource && input.resource !== MCP_AUDIENCE) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `resource 必須是 ${MCP_AUDIENCE}`
      )
    }

    // 未知的 scope 直接丟掉，不整個請求拒絕——client 要多要一些這裡還不
    // 認得的 scope 是它自己的事，consent 畫面只呈現我們認得、真的對應到
    // 工具的那些。
    const requestedScopes = input.requested_scopes.filter(isKnownScope)

    const [request] = await service.createMcpAuthorizationRequests([
      {
        client_id: input.client_id,
        redirect_uri: input.redirect_uri,
        code_challenge: input.code_challenge,
        code_challenge_method: input.code_challenge_method,
        resource: MCP_AUDIENCE,
        requested_scopes: toJsonArray(requestedScopes),
        state: input.state ?? null,
        status: "pending",
        expires_at: new Date(Date.now() + REQUEST_TTL_MS),
      },
    ])

    return new StepResponse({ id: request.id }, request.id)
  },
  async (requestId, { container }) => {
    if (!requestId) {
      return
    }

    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    await service.deleteMcpAuthorizationRequests([requestId])
  }
)

export const createMcpAuthorizationRequestWorkflow = createWorkflow(
  "create-mcp-authorization-request",
  (input: CreateMcpAuthorizationRequestInput) => {
    const result = createMcpAuthorizationRequestStep(input)
    return new WorkflowResponse(result)
  }
)
