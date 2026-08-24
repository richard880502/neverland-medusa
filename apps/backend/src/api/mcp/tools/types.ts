import type { MedusaContainer } from "@medusajs/framework/types"

import type { McpAuthContext } from "../lib/authenticate-mcp-request"

export type McpToolContext = {
  container: MedusaContainer
  auth: McpAuthContext
}

export type McpToolDefinition = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /**
   * 對應 issue #1 第 10 節「Tool annotations / confirmation」的要求，讓
   * MCP client 在呼叫前就知道這個工具是不是唯讀、會不會有副作用。
   */
  annotations?: {
    readOnlyHint?: boolean
    idempotentHint?: boolean
    destructiveHint?: boolean
  }
  handler: (
    args: Record<string, unknown>,
    context: McpToolContext
  ) => Promise<unknown>
}
