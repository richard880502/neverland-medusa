import { Button, Checkbox, Container, Heading, Label, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { useParams } from "react-router-dom"

import { sdk } from "../../../lib/sdk"
import { getMcpScopeLabel } from "../../../lib/mcp-scope-labels"

interface AuthorizationRequestView {
  client_name: string
  requested_scopes: string[]
}

/**
 * MCP OAuth 的 consent 頁。這一頁**不是**用 query string 帶授權請求的內容
 * 進來——requestId 是路徑參數，內容要另外查一次
 * `/admin/mcp/authorize-requests/:requestId`。這是刻意的設計：Medusa 後台
 * SPA 沒登入時會先導去 /login，登入後只帶回原始網址的 pathname，query
 * string 會整組消失。完整理由見
 * src/modules/neverland-mcp/models/mcp-authorization-request.ts。
 *
 * 寫入類 scope 預設不勾選（issue #1 acceptance criteria：「預設 connection
 * 為 read-only」）——這裡用簡單的字串判斷（結尾是不是 :read）決定預設
 * 勾選狀態，不從後端 import 判斷邏輯：這一頁是獨立的 Vite bundle，跟後端
 * 的 src/modules 不是同一個打包目標，不應該跨界 import。
 */
const McpAuthorizePage = () => {
  const { requestId } = useParams<{ requestId: string }>()

  const { data, isLoading, error } = useQuery({
    queryKey: ["mcp-authorize-request", requestId],
    queryFn: () =>
      sdk.client.fetch<AuthorizationRequestView>(
        `/admin/mcp/authorize-requests/${requestId}`
      ),
    enabled: Boolean(requestId),
  })

  const [grantedScopes, setGrantedScopes] = useState<string[] | null>(null)

  const scopes = data?.requested_scopes ?? []
  const selected =
    grantedScopes ?? scopes.filter((scope) => scope.endsWith(":read"))

  const toggleScope = (scope: string, checked: boolean) => {
    const base = grantedScopes ?? selected
    setGrantedScopes(
      checked ? [...base, scope] : base.filter((s) => s !== scope)
    )
  }

  const respond = useMutation({
    mutationFn: (action: "approve" | "deny") =>
      sdk.client.fetch<{ redirect_uri: string }>(
        `/admin/mcp/authorize-requests/${requestId}/${action}`,
        {
          method: "POST",
          body: action === "approve" ? { granted_scopes: selected } : undefined,
        }
      ),
    onSuccess: (res) => {
      window.location.href = res.redirect_uri
    },
    onError: (err: unknown) => {
      toast.error("處理失敗", {
        description: err instanceof Error ? err.message : "請重新連線",
      })
    },
  })

  if (isLoading) {
    return (
      <Container className="p-6">
        <Text>載入中…</Text>
      </Container>
    )
  }

  if (error || !data) {
    return (
      <Container className="p-6">
        <Text className="text-ui-fg-error">
          這個授權請求已經處理過，或已經過期，請重新從 AI client 發起連線。
        </Text>
      </Container>
    )
  }

  return (
    <Container className="max-w-lg p-6">
      <Heading level="h1">授權 MCP 連線</Heading>
      <Text className="text-ui-fg-subtle mt-2">
        「{data.client_name}」要求連進這個 Medusa 後台，以下列出它要求的
        權限範圍。
      </Text>

      <div className="mt-6 flex flex-col gap-y-3">
        {scopes.map((scope) => (
          <div key={scope} className="flex items-center gap-x-2">
            <Checkbox
              id={scope}
              checked={selected.includes(scope)}
              onCheckedChange={(checked) => toggleScope(scope, checked === true)}
            />
            <Label htmlFor={scope} className="flex flex-col">
              <span>{getMcpScopeLabel(scope)}</span>
              <span className="text-ui-fg-subtle text-xs">{scope}</span>
            </Label>
          </div>
        ))}
      </div>

      <div className="mt-8 flex justify-end gap-x-3">
        <Button
          variant="secondary"
          isLoading={respond.isPending && respond.variables === "deny"}
          onClick={() => respond.mutate("deny")}
        >
          拒絕
        </Button>
        <Button
          variant="primary"
          isLoading={respond.isPending && respond.variables === "approve"}
          onClick={() => respond.mutate("approve")}
        >
          允許
        </Button>
      </div>
    </Container>
  )
}

export default McpAuthorizePage
