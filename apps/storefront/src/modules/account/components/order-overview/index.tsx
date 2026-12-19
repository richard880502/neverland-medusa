"use client"

import { HttpTypes } from "@medusajs/types"

import type { OrderStatusMap } from "@lib/data/order-status"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { Button } from "@modules/common/components/ui"

import OrderCard from "../order-card"

const OrderOverview = ({
  orders,
  statuses,
}: {
  orders: HttpTypes.StoreOrder[]
  /** 各訂單的狀態（訂單 id → 狀態），查不到的訂單就沒有 */
  statuses?: OrderStatusMap
}) => {
  if (orders?.length) {
    return (
      <ul className="flex flex-col w-full divide-y divide-gray-200 border-y border-gray-200">
        {orders.map((o) => (
          <li key={o.id} className="py-6">
            <OrderCard order={o} status={statuses?.[o.id]} />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div
      className="w-full flex flex-col items-center gap-y-4"
      data-testid="no-orders-container"
    >
      <h2 className="text-large-semi">目前沒有訂單</h2>
      <p className="text-base-regular">您還沒有在新網站下過訂單。</p>
      <div className="mt-4">
        <LocalizedClientLink href="/" passHref>
          <Button data-testid="continue-shopping-button">繼續購物</Button>
        </LocalizedClientLink>
      </div>
    </div>
  )
}

export default OrderOverview
