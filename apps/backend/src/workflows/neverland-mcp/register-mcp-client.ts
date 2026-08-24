import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import { fromJsonArray, toJsonArray } from "../../modules/neverland-mcp/lib/json-array"
import { generateClientId } from "../../modules/neverland-mcp/lib/tokens"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type RegisterMcpClientInput = {
  redirect_uris: string[]
  client_name?: string
  token_endpoint_auth_method?: string
}

export type RegisterMcpClientResult = {
  client_id: string
  client_name: string
  redirect_uris: string[]
  token_endpoint_auth_method: "none"
}

/**
 * RFC 7591 動態 client 註冊——只接受 public client（沒有 client secret）。
 * redirect_uri 一律要求 https、不能帶 fragment，避免 authorization code
 * 透過 URL fragment 洩漏給不該看到的地方。
 */
const registerMcpClientStep = createStep(
  "register-mcp-client",
  async (input: RegisterMcpClientInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    if (
      input.token_endpoint_auth_method &&
      input.token_endpoint_auth_method !== "none"
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "只支援 public client（token_endpoint_auth_method 必須是 none）"
      )
    }

    if (!input.redirect_uris?.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "redirect_uris 不能是空的"
      )
    }

    for (const uri of input.redirect_uris) {
      let parsed: URL
      try {
        parsed = new URL(uri)
      } catch {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `redirect_uri 不是合法的網址：${uri}`
        )
      }

      if (parsed.protocol !== "https:" || parsed.hash) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `redirect_uri 必須是 https 且不能帶 fragment：${uri}`
        )
      }
    }

    const clientId = generateClientId()
    const clientName = input.client_name ?? "Unnamed MCP client"

    const [client] = await service.createMcpClients([
      {
        client_id: clientId,
        client_name: clientName,
        redirect_uris: toJsonArray(input.redirect_uris),
        token_endpoint_auth_method: "none",
      },
    ])

    const result: RegisterMcpClientResult = {
      client_id: client.client_id,
      client_name: client.client_name,
      redirect_uris: fromJsonArray<string>(client.redirect_uris),
      token_endpoint_auth_method: "none",
    }

    return new StepResponse(result, client.id)
  },
  async (clientId, { container }) => {
    if (!clientId) {
      return
    }

    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    await service.deleteMcpClients([clientId])
  }
)

export const registerMcpClientWorkflow = createWorkflow(
  "register-mcp-client",
  (input: RegisterMcpClientInput) => {
    const result = registerMcpClientStep(input)
    return new WorkflowResponse(result)
  }
)
