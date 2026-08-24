import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type DenyMcpAuthorizationRequestInput = {
  request_id: string
}

export type DenyMcpAuthorizationRequestResult = {
  redirect_uri: string
  state: string | null
}

/**
 * 使用者在 consent 畫面按 Deny——照 OAuth 規範導回
 * `redirect_uri?error=access_denied&state=...`，不建立任何連線/token。
 */
const denyMcpAuthorizationRequestStep = createStep(
  "deny-mcp-authorization-request",
  async (input: DenyMcpAuthorizationRequestInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const request = await service.retrieveMcpAuthorizationRequest(
      input.request_id
    )

    if (request.status === "pending") {
      await service.updateMcpAuthorizationRequests({
        selector: { id: request.id },
        data: { status: "denied", consumed_at: new Date() },
      })
    }

    const result: DenyMcpAuthorizationRequestResult = {
      redirect_uri: request.redirect_uri,
      state: request.state,
    }

    return new StepResponse(result)
  }
)

export const denyMcpAuthorizationRequestWorkflow = createWorkflow(
  "deny-mcp-authorization-request",
  (input: DenyMcpAuthorizationRequestInput) => {
    const result = denyMcpAuthorizationRequestStep(input)
    return new WorkflowResponse(result)
  }
)
