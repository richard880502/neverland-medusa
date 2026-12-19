import { HttpTypes } from "@medusajs/types"

import type { OrderLookupResult } from "@lib/data/order-lookup"
import { getOrderCode } from "@lib/util/order-code"
import { formatOrderDate, getPaymentLabel } from "@lib/util/order-status-labels"
import OrderProgress from "@modules/order/components/order-progress"

type OrderStatusPanelProps = {
  order: HttpTypes.StoreOrder
  status?: OrderLookupResult | null
}

/**
 * 會員訂單詳情最上面的區塊：訂單編號、訂購日期、進度條，以及付款狀態、
 * 取貨門市、物流編號。查不到狀態時只顯示編號與日期。
 */
const OrderStatusPanel = ({ order, status }: OrderStatusPanelProps) => {
  const facts = [
    { key: "payment-status", label: "付款狀態", value: getPaymentLabel(status?.payment_status) },
    { key: "pickup-store", label: "取貨門市", value: status?.pickup_store_name },
    { key: "logistics-number", label: "物流編號", value: status?.logistics_number },
  ].filter((fact) => Boolean(fact.value))

  return (
    <div className="flex flex-col gap-y-6" data-testid="order-status-panel">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-base-regular">
        <span>
          訂單編號：
          <span className="font-semibold text-ink" data-testid="order-id">
            {getOrderCode(order)}
          </span>
        </span>
        <span className="text-ui-fg-subtle">
          訂購日期：
          <span data-testid="order-date">
            {formatOrderDate(order.created_at)}
          </span>
        </span>
      </div>

      <OrderProgress progress={status?.progress} />

      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-base-regular">
          {facts.map((fact) => (
            <div key={fact.key} className="contents">
              <dt className="text-ui-fg-subtle">{fact.label}</dt>
              <dd data-testid={`order-${fact.key}`}>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

export default OrderStatusPanel
