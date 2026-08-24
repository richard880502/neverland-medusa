import { MedusaService } from "@medusajs/framework/utils"

import McpAccessToken from "./models/mcp-access-token"
import McpAuthorizationCode from "./models/mcp-authorization-code"
import McpAuthorizationRequest from "./models/mcp-authorization-request"
import McpBatchOperation from "./models/mcp-batch-operation"
import McpClient from "./models/mcp-client"
import McpConnection from "./models/mcp-connection"
import McpOrderOperation from "./models/mcp-order-operation"
import McpRefreshToken from "./models/mcp-refresh-token"

/**
 * MedusaService 會依模型名稱自動產生 list/create/update/delete 方法
 * （例如 McpConnection → listMcpConnections）。OAuth 流程本身的商業邏輯
 * （核發 token、核准/拒絕授權請求...）放在 workflow 裡直接組合這些自動
 * 產生的方法，這裡刻意不加額外 helper——跟這個專案「商業邏輯放
 * workflow，不放 service」的既有慣例一致。
 */
class NeverlandMcpModuleService extends MedusaService({
  McpClient,
  McpAuthorizationRequest,
  McpConnection,
  McpAuthorizationCode,
  McpAccessToken,
  McpRefreshToken,
  McpBatchOperation,
  McpOrderOperation,
}) {}

export default NeverlandMcpModuleService
