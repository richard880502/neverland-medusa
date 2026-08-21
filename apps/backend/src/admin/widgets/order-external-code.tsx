/**
 * 訂單詳情頁的「訂單編號」區塊，同時顯示對外編號跟內部序號。
 *
 * 背景：`display_id`（Medusa 內建、資料庫自增序列）依序遞增，會洩漏目前
 * 訂單量、也容易被亂猜去查到別人的訂單，跟使用者確認後不再對外顯示——
 * 前台跟通知信一律改顯示 `metadata.order_code`（「日期 + 隨機碼」格式，
 * 見 workflows/steps/assign-order-code.ts）。後台仍需要看到 `display_id`
 * 本身（內部核對、跟舊系統／客服對照都可能用到），所以這裡兩者一起列出，
 * 不是互相取代。
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text } from "@medusajs/ui"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/types"

const OrderExternalCodeWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const orderCode = (order.metadata?.order_code as string | undefined) ?? null

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">訂單編號</Heading>
      </div>

      <div className="px-6 py-4 flex flex-col gap-y-2">
        <div className="flex items-center justify-between">
          <Text size="small" className="text-ui-fg-subtle">
            對外顯示編號
          </Text>
          <Text size="small" weight="plus">
            {orderCode ?? "尚未產生"}
          </Text>
        </div>
        <div className="flex items-center justify-between">
          <Text size="small" className="text-ui-fg-subtle">
            內部序號
          </Text>
          <Text size="small">#{order.display_id}</Text>
        </div>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.before",
})

export default OrderExternalCodeWidget
