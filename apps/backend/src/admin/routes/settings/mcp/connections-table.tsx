import { clx, StatusBadge, Table, Text } from "@medusajs/ui"

import { getMcpClientTypeLabel } from "../../../lib/mcp-client-type-labels"
import {
  hasWriteScope,
  sortMcpConnections,
  type McpConnectionView,
} from "../../../lib/mcp-connections"
import { getMcpScopeLabel } from "../../../lib/mcp-scope-labels"
import { ConnectionActions } from "./connection-actions"

export function ConnectionsTable({
  connections,
}: {
  connections: McpConnectionView[]
}) {
  return (
    <Table>
      <Table.Header>
        <Table.Row>
          <Table.HeaderCell>助手</Table.HeaderCell>
          <Table.HeaderCell>權限</Table.HeaderCell>
          <Table.HeaderCell>狀態</Table.HeaderCell>
          <Table.HeaderCell>最後使用</Table.HeaderCell>
          <Table.HeaderCell className="w-12" />
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {sortMcpConnections(connections).map((connection) => {
          const revoked = Boolean(connection.revoked_at)
          const muted = revoked && "text-ui-fg-muted"

          return (
            <Table.Row key={connection.id}>
              <Table.Cell className="py-2">
                <Text size="small" weight="plus" className={clx(muted)}>
                  {connection.client_name}
                </Text>
                <Text
                  size="small"
                  className={clx("text-ui-fg-subtle", muted)}
                >
                  {getMcpClientTypeLabel(connection.client_type)}
                </Text>
              </Table.Cell>
              <Table.Cell className="py-2">
                <Text size="small" className={clx(muted)}>
                  {hasWriteScope(connection.scopes) ? "可寫入" : "唯讀"}
                </Text>
                <Text
                  size="small"
                  className={clx("text-ui-fg-subtle max-w-md", muted)}
                >
                  {connection.scopes.map(getMcpScopeLabel).join("、")}
                </Text>
              </Table.Cell>
              <Table.Cell className="whitespace-nowrap py-2">
                <StatusBadge color={revoked ? "grey" : "green"}>
                  {revoked ? "已撤銷" : "使用中"}
                </StatusBadge>
              </Table.Cell>
              <Table.Cell className={clx("py-2", muted)}>
                {connection.last_used_at
                  ? new Date(connection.last_used_at).toLocaleString("zh-TW")
                  : "尚未使用"}
              </Table.Cell>
              <Table.Cell className="py-2 text-right">
                {!revoked && <ConnectionActions connection={connection} />}
              </Table.Cell>
            </Table.Row>
          )
        })}
      </Table.Body>
    </Table>
  )
}
