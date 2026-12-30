import { useQuery } from "@tanstack/react-query"

import type { McpConnectionView } from "../../../lib/mcp-connections"
import { sdk } from "../../../lib/sdk"

export const MCP_CONNECTIONS_QUERY_KEY = ["mcp-connections"]

/** 只會拿到目前登入者自己的連線（見 api/admin/mcp/connections/route.ts）。 */
export function useMcpConnections() {
  return useQuery({
    queryKey: MCP_CONNECTIONS_QUERY_KEY,
    queryFn: () =>
      sdk.client.fetch<{ connections: McpConnectionView[] }>(
        "/admin/mcp/connections"
      ),
  })
}
