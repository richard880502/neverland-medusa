import { EllipsisHorizontal, XCircle } from "@medusajs/icons"
import { DropdownMenu, IconButton, toast, usePrompt } from "@medusajs/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import type { McpConnectionView } from "../../../lib/mcp-connections"
import { sdk } from "../../../lib/sdk"
import { MCP_CONNECTIONS_QUERY_KEY } from "./use-mcp-connections"

/** 單一連線的「…」選單。已撤銷的連線沒有任何可做的事，由表格決定不渲染。 */
export function ConnectionActions({
  connection,
}: {
  connection: McpConnectionView
}) {
  const prompt = usePrompt()
  const queryClient = useQueryClient()

  const revoke = useMutation({
    mutationFn: () =>
      sdk.client.fetch(`/admin/mcp/connections/${connection.id}/revoke`, {
        method: "POST",
      }),
    onSuccess: () => {
      toast.success("已撤銷連線")
      queryClient.invalidateQueries({ queryKey: MCP_CONNECTIONS_QUERY_KEY })
    },
    onError: (error: unknown) => {
      toast.error("撤銷失敗", {
        description: error instanceof Error ? error.message : "請查看伺服器日誌",
      })
    },
  })

  const confirmRevoke = async () => {
    const confirmed = await prompt({
      title: `撤銷「${connection.client_name}」？`,
      description:
        "這條連線的 token 會立即失效，要再使用得重新走一次授權。",
      confirmText: "撤銷",
      cancelText: "取消",
      variant: "danger",
    })

    if (confirmed) {
      revoke.mutate()
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <IconButton
          size="small"
          variant="transparent"
          type="button"
          aria-label={`${connection.client_name} 的操作`}
          disabled={revoke.isPending}
        >
          <EllipsisHorizontal />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item
          className="gap-x-2"
          onClick={() => void confirmRevoke()}
        >
          <XCircle className="text-ui-fg-subtle" />
          撤銷
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}
