import { defineRouteConfig } from "@medusajs/admin-sdk"
import { PuzzleSolid } from "@medusajs/icons"
import { Badge, Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { sdk } from "../../../lib/sdk"
import { getMcpScopeLabel } from "../../../lib/mcp-scope-labels"

interface McpConnectionView {
  id: string
  client_name: string
  scopes: string[]
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

const QUERY_KEY = ["mcp-connections"]

/**
 * 對應 issue #1 第 13 節「Medusa Admin Integrations UI」——目前只做「列出
 * 連線 + 撤銷」這個最小可用版本，不含批次操作紀錄的瀏覽（那個留給之後
 * 真正打磨後台體驗的階段）。
 */
const McpConnectionsPage = () => {
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      sdk.client.fetch<{ connections: McpConnectionView[] }>(
        "/admin/mcp/connections"
      ),
  })

  const revoke = useMutation({
    mutationFn: (id: string) =>
      sdk.client.fetch(`/admin/mcp/connections/${id}/revoke`, {
        method: "POST",
      }),
    onSuccess: () => {
      toast.success("已撤銷連線")
      queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (error: unknown) => {
      toast.error("撤銷失敗", {
        description: error instanceof Error ? error.message : "請查看伺服器日誌",
      })
    },
  })

  const connections = data?.connections ?? []

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">AI Assistants / MCP</Heading>
        <Text className="text-ui-fg-subtle mt-1" size="small">
          目前授權可以透過 MCP 連進這個後台的 AI client。撤銷後該連線的
          token 立即失效，需要重新走一次授權才能再連。
        </Text>
      </div>

      <div className="px-6 py-4">
        {isLoading ? (
          <Text size="small">載入中…</Text>
        ) : connections.length === 0 ? (
          <Text className="text-ui-fg-subtle" size="small">
            目前沒有任何連線。
          </Text>
        ) : (
          <div className="flex flex-col gap-y-4">
            {connections.map((connection) => (
              <div
                key={connection.id}
                className="flex items-center justify-between gap-x-4 border-b pb-4 last:border-b-0 last:pb-0"
              >
                <div>
                  <div className="flex items-center gap-x-2">
                    <Text weight="plus">{connection.client_name}</Text>
                    {connection.revoked_at && (
                      <Badge size="2xsmall" color="red">
                        已撤銷
                      </Badge>
                    )}
                  </div>
                  <Text className="text-ui-fg-subtle" size="small">
                    {connection.scopes.map(getMcpScopeLabel).join("、")}
                  </Text>
                  <Text className="text-ui-fg-subtle" size="small">
                    最後使用：
                    {connection.last_used_at
                      ? new Date(connection.last_used_at).toLocaleString()
                      : "尚未使用"}
                  </Text>
                </div>

                {!connection.revoked_at && (
                  <Button
                    size="small"
                    variant="danger"
                    isLoading={revoke.isPending && revoke.variables === connection.id}
                    onClick={() => revoke.mutate(connection.id)}
                  >
                    撤銷
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "AI Assistants / MCP",
  icon: PuzzleSolid,
})

export default McpConnectionsPage
