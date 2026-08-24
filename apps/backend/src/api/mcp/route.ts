/**
 * MCP Streamable HTTP endpoint（issue #1 Phase 1+2）。刻意放在 top-level，
 * 不掛 `/admin`——這裡的 bearer token 是我們自己發的 OAuth access token，
 * 不是 Medusa 原生的 auth scheme，`/admin` 前綴自動掛的
 * `authenticate("user", ...)` 完全不認得它。
 *
 * 無狀態設計（sessionIdGenerator: undefined）：每個請求都重新建一個
 * Server／transport，不維護 SSE session——跟 neverland-erp 已驗證的實作
 * 一致。GET／DELETE 一律回 405，因為沒有 session 可以開串流、也沒有
 * session 可以關。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js"

import { hasRequiredScopes } from "../../modules/neverland-mcp/lib/scopes"
import { authenticateMcpRequest } from "./lib/authenticate-mcp-request"
import { MCP_TOOLS, MCP_TOOLS_BY_NAME } from "./tools"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const auth = await authenticateMcpRequest(
    req.scope,
    req.headers.authorization
  )

  if (!auth) {
    res.status(401).json({ error: "invalid_token" })
    return
  }

  const server = new Server(
    { name: "neverland-medusa-mcp", version: "1.0.0" },
    { capabilities: { tools: {} } }
  )

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: MCP_TOOLS.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    })),
  }))

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = MCP_TOOLS_BY_NAME.get(request.params.name)

    if (!tool) {
      return {
        isError: true,
        content: [{ type: "text", text: `未知的工具：${request.params.name}` }],
      }
    }

    if (!hasRequiredScopes(auth.scopes, tool.name)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `這個連線沒有呼叫「${tool.name}」需要的 scope`,
          },
        ],
      }
    }

    try {
      const result = await tool.handler(
        (request.params.arguments ?? {}) as Record<string, unknown>,
        { container: req.scope, auth }
      )

      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      }
    } catch (error) {
      // workflow 引擎在 Redis-backed 的非同步執行路徑上，會把 step 丟出的
      // error 序列化再還原，還原後不一定還是 Error 的實例（原型會不見），
      // 但通常還留著 message 屬性——不能只判斷 instanceof Error，否則這種
      // 情況會落到 String(error) 印出沒用的 "[object Object]"。
      const message =
        error instanceof Error
          ? error.message
          : error !== null &&
              typeof error === "object" &&
              "message" in error &&
              typeof error.message === "string"
            ? error.message
            : String(error)

      return {
        isError: true,
        content: [{ type: "text", text: message }],
      }
    }
  })

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  })

  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)

  res.on("close", () => {
    transport.close()
    server.close()
  })
}

export const GET = async (
  _req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  res.status(405).json({ error: "method_not_allowed" })
}

export const DELETE = async (
  _req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  res.status(405).json({ error: "method_not_allowed" })
}
