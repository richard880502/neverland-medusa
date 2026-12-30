import { clx, Container, Heading, Text } from "@medusajs/ui"
import { useState, type ReactNode } from "react"

import {
  MCP_CLIENT_GUIDES,
  MCP_SERVER_NAME,
  type McpGuideStep,
} from "./client-guides"
import { CopyableLine } from "./copyable-line"
import { useMcpUrl } from "./use-mcp-url"

function NumberedStep({
  index,
  title,
  children,
}: {
  index: number
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex gap-x-4 px-6 py-4">
      <div className="bg-ui-bg-component text-ui-fg-subtle txt-compact-small-plus flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
        {index}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-y-3">
        <Text weight="plus" size="small" className="leading-6">
          {title}
        </Text>
        {children}
      </div>
    </div>
  )
}

export function InstallGuide() {
  const [selectedId, setSelectedId] = useState(MCP_CLIENT_GUIDES[0].id)
  const { data, isError } = useMcpUrl()

  const guide =
    MCP_CLIENT_GUIDES.find((item) => item.id === selectedId) ??
    MCP_CLIENT_GUIDES[0]

  const copyValue = (step: McpGuideStep) =>
    step.copy === "serverName" ? MCP_SERVER_NAME : data?.resource

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">安裝說明</Heading>
      </div>

      <NumberedStep index={1} title="選擇你的 AI 助手">
        <div className="flex flex-wrap gap-2">
          {MCP_CLIENT_GUIDES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === guide.id}
              onClick={() => setSelectedId(item.id)}
              className={clx(
                "txt-compact-small-plus bg-ui-bg-base hover:bg-ui-bg-base-hover focus-visible:shadow-borders-focus min-w-32 rounded-lg px-4 py-3 outline-none",
                item.id === guide.id
                  ? "shadow-borders-interactive-with-active text-ui-fg-base"
                  : "shadow-elevation-card-rest text-ui-fg-subtle"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Text size="small" className="text-ui-fg-muted">
          Claude Code、Codex、Cursor、VS Code 目前無法連線：它們用本機回呼網址登入，這個後台只接受
          https。
        </Text>

        {isError && (
          <Text size="small" className="text-ui-fg-error">
            讀不到連線網址，請重新整理頁面。
          </Text>
        )}

        <ol className="flex list-decimal flex-col gap-y-2 pl-5">
          {guide.steps.map((step) => {
            const value = step.copy ? copyValue(step) : undefined

            return (
              <li key={step.text} className="txt-compact-small">
                <div className="flex flex-col gap-y-1.5">
                  <span className="leading-6">{step.text}</span>
                  {value && <CopyableLine value={value} />}
                </div>
              </li>
            )
          })}
        </ol>
        <Text size="small" className="text-ui-fg-subtle">
          {guide.note}
        </Text>
      </NumberedStep>

      <NumberedStep index={2} title="登入並確認權限">
        <Text size="small" className="text-ui-fg-subtle">
          AI 助手會開啟這個後台的同意畫面（還沒登入的話會先要你登入）。預設只給唯讀權限，要讓助手修改資料，得在同意畫面一項一項勾選寫入權限。
        </Text>
      </NumberedStep>
    </Container>
  )
}
