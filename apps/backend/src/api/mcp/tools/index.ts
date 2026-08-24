import { orderTools } from "./orders"
import { orderWriteTools } from "./order-write"
import { productBatchTools } from "./product-batch"
import { productTools } from "./products"
import { productWriteTools } from "./product-write"
import type { McpToolDefinition } from "./types"

export type { McpToolContext, McpToolDefinition } from "./types"

export const MCP_TOOLS: McpToolDefinition[] = [
  ...productTools,
  ...orderTools,
  ...productBatchTools,
  ...productWriteTools,
  ...orderWriteTools,
]

export const MCP_TOOLS_BY_NAME = new Map(
  MCP_TOOLS.map((tool) => [tool.name, tool])
)
