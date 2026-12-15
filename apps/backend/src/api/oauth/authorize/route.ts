/**
 * OAuth authorization endpoint。公開端點，只做最小驗證（見
 * createMcpAuthorizationRequestWorkflow），然後把請求存成一筆
 * pending 紀錄並導向後台的 consent 頁——不能直接把 code_challenge、
 * redirect_uri 這些參數塞進導向網址的 query string 轉交給後台頁面，
 * 因為 Medusa 後台 SPA 沒登入時會先導去 /login，登入後只帶回原始網址的
 * pathname，query string 會整組消失（見
 * modules/neverland-mcp/models/mcp-authorization-request.ts 的說明）。
 *
 * 驗證失敗時：如果 redirect_uri 還沒驗證過（沒查到 client、或跟註冊清單
 * 不吻合），不能導回那個 redirect_uri——那等於一個開放重定向漏洞。這種
 * 情況直接回錯誤頁面，不做任何導向。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { createMcpAuthorizationRequestWorkflow } from "../../../workflows/neverland-mcp/create-mcp-authorization-request"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const query = req.query as Record<string, string | undefined>

  if (query.response_type !== "code") {
    res.status(400).json({
      error: "unsupported_response_type",
      error_description: "只支援 response_type=code",
    })
    return
  }

  if (!query.client_id || !query.redirect_uri || !query.code_challenge) {
    res.status(400).json({
      error: "invalid_request",
      error_description: "缺少 client_id、redirect_uri 或 code_challenge",
    })
    return
  }

  try {
    const { result } = await createMcpAuthorizationRequestWorkflow(
      req.scope
    ).run({
      input: {
        client_id: query.client_id,
        redirect_uri: query.redirect_uri,
        code_challenge: query.code_challenge,
        code_challenge_method: query.code_challenge_method ?? "S256",
        resource: query.resource,
        requested_scopes: (query.scope ?? "").split(" ").filter(Boolean),
        state: query.state,
      },
    })

    res.redirect(`/app/mcp-authorize/${result.id}`)
  } catch (error) {
    if (MedusaError.isMedusaError(error)) {
      res.status(400).json({
        error: "invalid_request",
        error_description: error.message,
      })
      return
    }

    throw error
  }
}
