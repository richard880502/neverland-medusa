"use client"

import { XMark } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import React from "react"

import type { OrderLookupResult } from "@lib/data/order-lookup"
import AccountPageHeader from "@modules/account/components/page-header"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Help from "@modules/order/components/help"
import Items from "@modules/order/components/items"
import OrderStatusPanel from "@modules/order/components/order-status-panel"
import OrderSummary from "@modules/order/components/order-summary"
import ShippingDetails from "@modules/order/components/shipping-details"

type OrderDetailsTemplateProps = {
  order: HttpTypes.StoreOrder
  /** 這筆訂單的狀態（進度、付款、門市、物流編號）；查不到時是 null */
  status?: OrderLookupResult | null
}

const OrderDetailsTemplate: React.FC<OrderDetailsTemplateProps> = ({
  order,
  status,
}) => {
  return (
    <div className="flex flex-col justify-center">
      <AccountPageHeader
        title="訂單詳情"
        action={
          <LocalizedClientLink
            href="/account/orders"
            className="flex items-center gap-2 text-base-regular text-ui-fg-subtle hover:text-ui-fg-base"
            data-testid="back-to-overview-button"
          >
            <XMark /> 返回訂單列表
          </LocalizedClientLink>
        }
      />
      <div
        className="flex flex-col gap-4 h-full bg-white w-full"
        data-testid="order-details-container"
      >
        <OrderStatusPanel order={order} status={status} />
        <Items order={order} />
        <ShippingDetails order={order} compact />
        <OrderSummary order={order} compact total={status?.total} />
        <Help compact />
      </div>
    </div>
  )
}

export default OrderDetailsTemplate
