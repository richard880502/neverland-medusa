/**
 * consent 頁讀取待處理授權請求的內容。`/admin` 前綴已經自動掛驗證，
 * 這裡不用再檢查登入狀態。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_MCP } from "../../../../../modules/neverland-mcp"
import type NeverlandMcpModuleService from "../../../../../modules/neverland-mcp/service"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const service =
    req.scope.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

  const request = await service.retrieveMcpAuthorizationRequest(
    req.params.requestId
  )

  if (request.status !== "pending" || request.expires_at.getTime() < Date.now()) {
    res.status(410).json({ message: "這個授權請求已經處理過，或已經過期" })
    return
  }

  const [client] = await service.listMcpClients({
    client_id: request.client_id,
  })

  if (!client) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "找不到對應的 client")
  }

  res.json({
    client_name: client.client_name,
    requested_scopes: request.requested_scopes,
  })
}
