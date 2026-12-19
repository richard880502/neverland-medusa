import { HttpTypes } from "@medusajs/types"
import { Text } from "@modules/common/components/ui"
import { getOrderCode } from "@lib/util/order-code"

type OrderDetailsProps = {
  order: HttpTypes.StoreOrder
  showStatus?: boolean
}

const OrderDetails = ({ order, showStatus }: OrderDetailsProps) => {
  const formatStatus = (str: string) => {
    const formatted = str.split("_").join(" ")

    return formatted.slice(0, 1).toUpperCase() + formatted.slice(1)
  }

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

      <div className="flex items-center text-compact-small gap-x-4 mt-4">
        {showStatus && (
          <>
            <Text>
              出貨狀態：{" "}
              <span className="text-ui-fg-subtle " data-testid="order-status">
                {formatStatus(order.fulfillment_status)}
              </span>
            </Text>
            <Text>
              付款狀態：{" "}
              <span
                className="text-ui-fg-subtle "
                sata-testid="order-payment-status"
              >
                {formatStatus(order.payment_status)}
              </span>
            </Text>
          </>
        )}
      </div>
    </div>
  )
}

export default OrderDetails
