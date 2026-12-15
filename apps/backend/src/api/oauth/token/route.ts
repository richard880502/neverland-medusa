/**
 * OAuth token endpoint。公開端點——身分驗證就是「有沒有一組有效的
 * authorization code 或 refresh token」本身，見 issueMcpTokensWorkflow。
 *
 * 表單編碼（application/x-www-form-urlencoded），照 OAuth 規範走。
 * client_id 可能來自表單本身或省略（public client 沒有 secret）。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { issueMcpTokensWorkflow } from "../../../workflows/neverland-mcp/issue-mcp-tokens"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, string | undefined>

  if (!body.client_id) {
    res.status(400).json({
      error: "invalid_request",
      error_description: "缺少 client_id",
    })
    return
  }

  try {
    let result

    if (body.grant_type === "authorization_code") {
      if (!body.code || !body.redirect_uri || !body.code_verifier) {
        res.status(400).json({
          error: "invalid_request",
          error_description: "缺少 code、redirect_uri 或 code_verifier",
        })
        return
      }

      ;({ result } = await issueMcpTokensWorkflow(req.scope).run({
        input: {
          grant_type: "authorization_code",
          code: body.code,
          redirect_uri: body.redirect_uri,
          code_verifier: body.code_verifier,
          client_id: body.client_id,
        },
      }))
    } else if (body.grant_type === "refresh_token") {
      if (!body.refresh_token) {
        res.status(400).json({
          error: "invalid_request",
          error_description: "缺少 refresh_token",
        })
        return
      }

      ;({ result } = await issueMcpTokensWorkflow(req.scope).run({
        input: {
          grant_type: "refresh_token",
          refresh_token: body.refresh_token,
          client_id: body.client_id,
        },
      }))
    } else {
      res.status(400).json({
        error: "unsupported_grant_type",
        error_description: "只支援 authorization_code 跟 refresh_token",
      })
      return
    }

    res.json(result)
  } catch (error) {
    if (MedusaError.isMedusaError(error)) {
      res.status(400).json({ error: "invalid_grant" })
      return
    }

    throw error
  }
}
