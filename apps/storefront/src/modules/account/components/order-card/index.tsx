import { HttpTypes } from "@medusajs/types"

import type { OrderLookupResult } from "@lib/data/order-lookup"
import { convertToLocale } from "@lib/util/money"
import { getOrderCode } from "@lib/util/order-code"
import { formatOrderDate } from "@lib/util/order-status-labels"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import OrderStatusBadge from "@modules/order/components/order-status-badge"
import Thumbnail from "@modules/products/components/thumbnail"

/** 列表上最多顯示幾張商品縮圖，其餘用「+N」表示 */
const MAX_THUMBNAILS = 4

type OrderCardProps = {
  order: HttpTypes.StoreOrder
  /** 這筆訂單的狀態；查不到時不顯示標籤 */
  status?: OrderLookupResult | null
}

const OrderCard = ({ order, status }: OrderCardProps) => {
  const items = order.items ?? []
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0)
  const hiddenItems = Math.max(0, items.length - MAX_THUMBNAILS)

  return (
    <div className="bg-white flex flex-col gap-y-3" data-testid="order-card">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-large-semi text-ink">
            #<span data-testid="order-display-id">{getOrderCode(order)}</span>
          </span>
          <OrderStatusBadge status={status} />
        </div>
        <LocalizedClientLink
          href={`/account/orders/details/${order.id}`}
          className="text-base-regular text-ink underline underline-offset-4 hover:text-ui-fg-subtle"
          data-testid="order-details-link"
        >
          查看詳情
        </LocalizedClientLink>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 text-base-regular text-ui-fg-subtle">
        <span data-testid="order-created-at">
          {formatOrderDate(order.created_at)}
        </span>
        <span aria-hidden>·</span>
        {/* 付款取消時 Medusa 的 order.total 會變 0，狀態裡的 total 才是原本的金額 */}
        <span data-testid="order-amount">
          {convertToLocale({
            amount: status?.total ?? order.total,
            currency_code: order.currency_code,
          })}
        </span>
        <span aria-hidden>·</span>
        <span>{`${totalQuantity} 件商品`}</span>
      </div>

      <ul className="flex flex-wrap items-center gap-3">
        {items.slice(0, MAX_THUMBNAILS).map((item) => (
          <li
            key={item.id}
            className="w-16"
            title={item.title}
            data-testid="order-item"
          >
            <Thumbnail
              thumbnail={item.thumbnail}
              images={[]}
              size="square"
              alt={item.title}
            />
          </li>
        ))}
        {hiddenItems > 0 && (
          <li className="text-base-regular text-ui-fg-subtle">
            +{hiddenItems}
          </li>
        )}
      </ul>
    </div>
  )
}

export default OrderCard
