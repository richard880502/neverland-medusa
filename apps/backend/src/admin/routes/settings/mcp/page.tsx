import { defineRouteConfig } from "@medusajs/admin-sdk"
import { PuzzleSolid, SquareTwoStack } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  FocusModal,
  Heading,
  IconButton,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { sdk } from "../../../lib/sdk"
import { getMcpClientTypeLabel } from "../../../lib/mcp-client-type-labels"
import { getMcpScopeLabel } from "../../../lib/mcp-scope-labels"

interface McpConnectionView {
  id: string
  client_name: string
  client_type: string | null
  scopes: string[]
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

const QUERY_KEY = ["mcp-connections"]

/**
 * MCP 網址一定要從這個已經公開、不需要登入的 discovery 端點拿，不能用
 * `window.location.origin`——那正是 lib/audience.ts 裡明講過的「用瀏覽器
 * 當下的 host 重算」這一類作法，跟這個功能刻意避開的那個坑（sibling
 * 專案的 audience 在不同階段各自重算、邊緣節點 host 不一致就悄悄兌不起來）
 * 是同一個風險。/.well-known/oauth-protected-resource 回的 resource 欄位
 * 才是 OAuth／/mcp 全程唯一信任的那個值。
 */
function useMcpUrl() {
  return useQuery({
    queryKey: ["mcp-protected-resource-metadata"],
    queryFn: () =>
      sdk.client.fetch<{ resource: string }>(
        "/.well-known/oauth-protected-resource"
      ),
    staleTime: 5 * 60 * 1000,
  })
}

function CopyableLine({ value }: { value: string }) {
  return (
    <div className="bg-ui-bg-subtle flex items-center justify-between gap-x-2 rounded-md border px-3 py-2">
      <Text size="small" className="font-mono break-all">
        {value}
      </Text>
      <IconButton
        size="small"
        variant="transparent"
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(value)
          toast.success("已複製")
        }}
      >
        <SquareTwoStack />
      </IconButton>
    </div>
  )
}

/**
 * 「連結 ChatGPT」「連結 Codex」點下去實際能做的事——已經查證過 ChatGPT
 * 跟 Codex 都沒有第三方網站可以觸發的深連結機制（ChatGPT 只能手動貼
 * 網址；Codex 有官方 CLI 但一樣要使用者自己執行指令），所以這兩個對話框
 * 從頭到尾不會呼叫後端，純粹是把網址／指令準備好給使用者複製，真正的
 * OAuth 授權是使用者貼上去之後由 ChatGPT／Codex 自己發起，跟現有流程
 * 完全共用、沒有任何分岔。
 */
function ConnectChatGptDialog() {
  const [open, setOpen] = useState(false)
  const { data } = useMcpUrl()

  return (
    <FocusModal open={open} onOpenChange={setOpen}>
      <FocusModal.Trigger asChild>
        <Button variant="secondary">連結 ChatGPT</Button>
      </FocusModal.Trigger>
      <FocusModal.Content>
        <FocusModal.Header />
        <FocusModal.Body className="flex flex-col gap-y-4 px-6 py-8">
          <FocusModal.Title>連結 ChatGPT</FocusModal.Title>
          <Text className="text-ui-fg-subtle" size="small">
            ChatGPT 目前沒有提供第三方網站可以直接觸發的一鍵安裝流程，需要
            自己到 ChatGPT 的設定裡貼上這個網址。
          </Text>

          {data?.resource && <CopyableLine value={data.resource} />}

          <ol className="text-ui-fg-subtle list-decimal space-y-1 pl-5 text-sm">
            <li>在 ChatGPT 設定裡開啟「Developer Mode」</li>
            <li>前往 Settings → Connectors → Create</li>
            <li>貼上上面複製的網址</li>
            <li>依畫面指示完成登入授權（就是這個後台的 Allow 畫面）</li>
          </ol>
        </FocusModal.Body>
      </FocusModal.Content>
    </FocusModal>
  )
}

function ConnectCodexDialog() {
  const [open, setOpen] = useState(false)
  const { data } = useMcpUrl()
  const mcpUrl = data?.resource

  return (
    <FocusModal open={open} onOpenChange={setOpen}>
      <FocusModal.Trigger asChild>
        <Button variant="secondary">連結 Codex</Button>
      </FocusModal.Trigger>
      <FocusModal.Content>
        <FocusModal.Header />
        <FocusModal.Body className="flex flex-col gap-y-4 px-6 py-8">
          <FocusModal.Title>連結 Codex</FocusModal.Title>
          <Text className="text-ui-fg-subtle" size="small">
            Codex 有官方 CLI 指令可以設定遠端 MCP server，把下面兩行指令
            複製貼到終端機執行即可。
          </Text>

          {mcpUrl && (
            <div className="flex flex-col gap-y-2">
              <CopyableLine value={`codex mcp add neverland --url ${mcpUrl}`} />
              <CopyableLine value="codex mcp login neverland" />
            </div>
          )}

          <Text className="text-ui-fg-subtle" size="small">
            第二個指令會開啟瀏覽器完成登入授權（也就是這個後台的 Allow
            畫面）。
          </Text>
        </FocusModal.Body>
      </FocusModal.Content>
    </FocusModal>
  )
}

/**
 * 對應 issue #1 第 13 節「Medusa Admin Integrations UI」跟後續補的
 * 「AI Assistant One-click Onboarding」留言。頁面分三段：連結 AI 助手
 * （guided setup，不是真的一鍵深連結——理由見上面兩個 Dialog 元件的
 * 註解）、分隔線、已連結的 AI 助手（列表 + 撤銷，邏輯不變）。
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
        <Heading level="h2">AI Assistants</Heading>
        <Text className="text-ui-fg-subtle mt-1" size="small">
          用 ChatGPT、Codex 這類支援 MCP 的 AI 助手管理這個 Medusa 後台。
        </Text>
      </div>

      <div className="px-6 py-4">
        <Text weight="plus" size="small">
          連結 AI 助手
        </Text>
        <Text className="text-ui-fg-subtle mt-1 mb-4" size="small">
          點擊後會提供連線網址或指令，實際連線仍需要在 AI 助手那邊完成，
          並在下一步同意這個後台要求的權限範圍。
        </Text>
        <div className="flex gap-x-3">
          <ConnectChatGptDialog />
          <ConnectCodexDialog />
        </div>
      </div>

      <div className="px-6 py-4">
        <Text weight="plus" size="small">
          已連結的 AI 助手
        </Text>
        <Text className="text-ui-fg-subtle mt-1 mb-4" size="small">
          撤銷後該連線的 token 立即失效，需要重新走一次授權才能再連。
        </Text>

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
                    <Badge size="2xsmall">
                      {getMcpClientTypeLabel(connection.client_type)}
                    </Badge>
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
  label: "AI Assistants",
  icon: PuzzleSolid,
})

export default McpConnectionsPage
