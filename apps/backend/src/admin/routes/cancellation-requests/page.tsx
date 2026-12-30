/**
 * 「取消請求」後台頁面——列出所有顧客提出過取消請求、還沒被處理的訂單。
 *
 * 為什麼要開一個獨立頁面，而不是在原生訂單列表加一欄狀態或一個篩選條件：
 * Medusa admin-sdk（`@medusajs/admin-sdk` 2.18.0，見其 index.d.ts）只開放
 * `defineWidgetConfig`（往既有頁面的固定 zone 插內容）跟
 * `defineRouteConfig`（掛一個全新頁面），沒有任何 API 可以替換或擴充
 * Medusa 原生訂單列表表格本身的欄位／篩選條件——那張表格是核心後台自己
 * 渲染的，不是透過這套擴充機制組出來的。這裡改用一個獨立的「取消請求」
 * 清單頁達到同樣的「讓管理員方便找到這些訂單」的目的，並在原生訂單列表頁
 * 補一個小提示 widget 導過來（見
 * admin/widgets/order-list-cancellation-requests-banner.tsx）。
 *
 * `nested: "/orders"` 讓這個項目掛在側邊欄「訂單」底下（跟 Medusa 自己的
 * 「Drafts」同一種掛法，"/orders" 是 `NestedRoutePosition` 型別允許的
 * 固定值之一——見 @medusajs/admin-shared 的 NESTED_ROUTE_POSITIONS），
 * 而不是變成側邊欄最上層一個獨立項目。
 *
 * 資料來源見 api/admin/orders/cancellation-requests/route.ts 的說明——
 * Medusa 訂單的可過濾欄位不含 metadata，這支端點用「掃描非取消訂單、
 * 記憶體比對 metadata」的方式收集清單。
 */

import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ArrowUturnLeft } from "@medusajs/icons"
import { Alert, Container, Heading, Table, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"

import { sdk } from "../../lib/sdk"

type CancellationRequestOrder = {
  id: string
  display_id: number | null
  email: string | null
  currency_code: string
  total: number
  created_at: string
  metadata: {
    order_code?: string
    cancellation_requested_at?: string
    cancellation_requested_reason?: string | null
  } | null
  customer?: { first_name?: string | null; last_name?: string | null } | null
}

type CancellationRequestsResponse = {
  orders: CancellationRequestOrder[]
  count: number
  scan_limit_reached: boolean
}

function formatAmount(total: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat("zh-TW", {
      style: "currency",
      currency: currencyCode.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(total)
  } catch {
    return `${total} ${currencyCode.toUpperCase()}`
  }
}

const CancellationRequestsPage = () => {
  const { data, isLoading, isError } = useQuery<CancellationRequestsResponse>({
    queryKey: ["cancellation-requests"],
    queryFn: () =>
      sdk.client.fetch<CancellationRequestsResponse>(
        "/admin/orders/cancellation-requests"
      ),
  })

  const orders = data?.orders ?? []
  // 讀取失敗時不能顯示「共 0 筆」或「目前沒有」——那會讓管理員以為真的沒有
  // 待處理的請求。只有連舊資料都沒有時才把筆數換成「讀取失敗」。
  const countLabel = isLoading
    ? "載入中…"
    : isError && !data
      ? "讀取失敗"
      : `共 ${orders.length} 筆待處理`

  return (
    <Container className="p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <div>
          <Heading level="h1">取消請求</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            顧客提出取消、還沒處理的訂單。
          </Text>
        </div>
        <Text size="small" className="text-ui-fg-subtle whitespace-nowrap">
          {countLabel}
        </Text>
      </div>

      {isError && (
        <div className="px-6 pb-4">
          <Alert variant="error">
            讀不到取消請求的資料，請重新整理頁面。
          </Alert>
        </div>
      )}

      {data?.scan_limit_reached && (
        <div className="px-6 pb-4">
          <Alert variant="warning">
            訂單掃描筆數已達安全上限，這份清單可能不完整——訂單量已經成長到
            需要重新設計這支查詢的規模了，請通知工程處理。
          </Alert>
        </div>
      )}

      {!isLoading && !isError && orders.length === 0 && (
        <div className="border-t px-6 py-8 text-center">
          <Text size="small" className="text-ui-fg-subtle">目前沒有待處理的取消請求。</Text>
        </div>
      )}

      {orders.length > 0 && (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>訂單編號</Table.HeaderCell>
              <Table.HeaderCell>顧客</Table.HeaderCell>
              <Table.HeaderCell>要求時間</Table.HeaderCell>
              <Table.HeaderCell>原因</Table.HeaderCell>
              <Table.HeaderCell>總計</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {orders.map((order) => {
              const displayCode =
                order.metadata?.order_code ?? order.display_id ?? order.id
              const requestedAt = order.metadata?.cancellation_requested_at
              const reason = order.metadata?.cancellation_requested_reason
              const customerName = [
                order.customer?.first_name,
                order.customer?.last_name,
              ]
                .filter(Boolean)
                .join(" ")

              return (
                <Table.Row key={order.id}>
                  <Table.Cell>
                    <Link to={`/orders/${order.id}`} className="text-ui-fg-interactive">
                      #{displayCode}
                    </Link>
                  </Table.Cell>
                  <Table.Cell>
                    {customerName || order.email || "—"}
                  </Table.Cell>
                  <Table.Cell>
                    {requestedAt
                      ? new Date(requestedAt).toLocaleString("zh-TW", {
                          timeZone: "Asia/Taipei",
                        })
                      : "—"}
                  </Table.Cell>
                  <Table.Cell>{reason || "（未附上原因）"}</Table.Cell>
                  <Table.Cell>
                    {formatAmount(order.total, order.currency_code)}
                  </Table.Cell>
                </Table.Row>
              )
            })}
          </Table.Body>
        </Table>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "取消請求",
  icon: ArrowUturnLeft,
  nested: "/orders",
})

export default CancellationRequestsPage
