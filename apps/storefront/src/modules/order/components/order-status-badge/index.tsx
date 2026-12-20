import type { OrderLookupResult } from "@lib/data/order-lookup"
import {
  getOrderStageLabel,
  getOrderStageTone,
  type OrderStageTone,
} from "@lib/util/order-status-labels"
import { clx } from "@modules/common/components/ui"

const TONE_CLASSES: Record<OrderStageTone, string> = {
  failed: "border-red-200 bg-red-50 text-red-700",
  done: "border-gray-200 bg-gray-100 text-ui-fg-subtle",
  active: "border-ink text-ink",
}

type OrderStatusBadgeProps = {
  status?: OrderLookupResult | null
}

/**
 * 訂單目前階段的小標籤（訂單列表、帳號總覽用）。
 * 沒有狀態資料時不顯示，不要自己用訂單欄位推算。
 */
const OrderStatusBadge = ({ status }: OrderStatusBadgeProps) => {
  const label = getOrderStageLabel(status?.progress)

  if (!label) {
    return null
  }

  return (
    <span
      className={clx(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-small-regular",
        TONE_CLASSES[getOrderStageTone(status?.progress)]
      )}
      data-testid="order-status-badge"
    >
      {label}
    </span>
  )
}

export default OrderStatusBadge
