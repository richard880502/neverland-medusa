import { defineRouteConfig } from "@medusajs/admin-sdk"
import { PuzzleSolid } from "@medusajs/icons"
import { Container, Heading, Text } from "@medusajs/ui"

import { countActiveMcpConnections } from "../../../lib/mcp-connections"
import { ConnectionsTable } from "./connections-table"
import { InstallGuide } from "./install-guide"
import { useMcpConnections } from "./use-mcp-connections"

/**
 * 「設定 → AI 助手」（issue #1 第 13 節）：上面是自己的連線清單，下面是
 * 安裝說明。權限在連線後無法修改，要改只能撤銷後重新授權。
 */
const McpConnectionsPage = () => {
  const { data, isLoading, isError } = useMcpConnections()
  const connections = data?.connections ?? []

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div>
            <Heading>AI 助手</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              讓支援 MCP 的 AI 助手用你的身分查詢、管理這個商店。
            </Text>
          </div>
          {data && (
            <Text size="small" className="text-ui-fg-subtle whitespace-nowrap">
              {`${countActiveMcpConnections(connections)} 個使用中`}
            </Text>
          )}
        </div>

        {isLoading || isError || connections.length === 0 ? (
          <div className="px-6 py-8 text-center">
            <Text size="small" className="text-ui-fg-subtle">
              {isLoading
                ? "載入中…"
                : isError
                  ? "讀不到連線清單，請重新整理頁面。"
                  : "目前沒有任何連線，照下面的安裝說明加入第一個 AI 助手。"}
            </Text>
          </div>
        ) : (
          <ConnectionsTable connections={connections} />
        )}
      </Container>

      <InstallGuide />
    </div>
  )
}

export const config = defineRouteConfig({
  label: "AI 助手",
  icon: PuzzleSolid,
})

export default McpConnectionsPage
