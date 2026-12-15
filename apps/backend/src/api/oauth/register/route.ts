/**
 * RFC 7591 動態 client 註冊。公開端點——只允許 public client，驗證邏輯
 * 在 registerMcpClientWorkflow 裡（見該檔案說明）。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { registerMcpClientWorkflow } from "../../../workflows/neverland-mcp/register-mcp-client"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as {
    redirect_uris?: string[]
    client_name?: string
    token_endpoint_auth_method?: string
  }

  try {
    const { result } = await registerMcpClientWorkflow(req.scope).run({
      input: {
        redirect_uris: body.redirect_uris ?? [],
        client_name: body.client_name,
        token_endpoint_auth_method: body.token_endpoint_auth_method,
      },
    })

    res.status(201).json({
      client_id: result.client_id,
      client_name: result.client_name,
      redirect_uris: result.redirect_uris,
      token_endpoint_auth_method: result.token_endpoint_auth_method,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    })
  } catch (error) {
    if (MedusaError.isMedusaError(error)) {
      res.status(400).json({
        error: "invalid_client_metadata",
        error_description: error.message,
      })
      return
    }

    throw error
  }
}
