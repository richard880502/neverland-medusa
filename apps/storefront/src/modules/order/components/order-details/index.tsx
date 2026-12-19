import { HttpTypes } from "@medusajs/types"
import { Text } from "@modules/common/components/ui"
import { getOrderCode } from "@lib/util/order-code"

type OrderDetailsProps = {
  order: HttpTypes.StoreOrder
}

/**
 * 訂單完成頁最上面的說明（確認信寄到哪、訂購日期、訂單編號）。
 * 會員頁的訂單狀態另外用 order-status-panel，不放在這裡。
 */
const OrderDetails = ({ order }: OrderDetailsProps) => {
  return (
    <div>
      <Text>
        訂單確認信已寄送至{" "}
        <span
          className="text-ui-fg-medium-plus font-semibold"
          data-testid="order-email"
        >
          {order.email}
        </span>
        。
      </Text>
      <Text className="mt-2 text-ui-fg-subtle" data-testid="order-email-spam-hint">
        若幾分鐘內沒收到，請先查看垃圾郵件匣。
      </Text>
      <Text className="mt-2">
        訂購日期：{" "}
        <span data-testid="order-date">
          {new Date(order.created_at).toLocaleDateString("zh-TW")}
        </span>
      </Text>
      <Text className="mt-2 text-ui-fg-interactive">
        訂單編號：{" "}
        <span data-testid="order-id">{getOrderCode(order)}</span>
      </Text>

    </div>
  )
}

export default OrderDetails
