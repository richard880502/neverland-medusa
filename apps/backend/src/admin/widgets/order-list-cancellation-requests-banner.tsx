/**
 * 訂單列表頁最上方的小提示：有幾筆待處理的取消請求，點了直接跳到專屬的
 * 「取消請求」頁面（見 admin/routes/cancellation-requests/page.tsx 開頭
 * 的說明——原生訂單列表沒有可以擴充欄位/篩選條件的 API，所以用這個
 * banner + 獨立頁面達到「方便管理員找到這些訂單」的效果）。
 *
 * 沒有待處理請求時完全不顯示，不佔位置。
 */

import { Alert, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { defineWidgetConfig } from "@medusajs/admin-sdk"

import { sdk } from "../lib/sdk"

type CancellationRequestsResponse = {
  count: number
}

const OrderListCancellationRequestsBanner = () => {
  const { data } = useQuery<CancellationRequestsResponse>({
    queryKey: ["cancellation-requests"],
    queryFn: () =>
      sdk.client.fetch<CancellationRequestsResponse>(
        "/admin/orders/cancellation-requests"
      ),
  })

  const count = data?.count ?? 0

  if (count === 0) {
    return null
  }

  return (
    <Alert variant="warning" className="mb-4">
      <Text size="small">
        有 <span className="font-semibold">{count}</span> 筆待處理的取消請求——
        <Link to="/cancellation-requests" className="text-ui-fg-interactive underline">
          前往查看
        </Link>
      </Text>
    </Alert>
  )
}

export const config = defineWidgetConfig({
  zone: "order.list.before",
})

export default OrderListCancellationRequestsBanner
