import { Metadata } from "next"

import { lookupOrderStatus } from "@lib/data/order-lookup"
import TrackOrder from "@modules/account/components/track-order"

export const metadata: Metadata = {
  title: "查詢訂單",
  description: "輸入訂單編號與 Email 查詢訂單狀態。",
}

type SearchParams = Promise<{ order_code?: string; email?: string }>

export default async function TrackOrderPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const { order_code, email } = await searchParams
  const orderCode = order_code?.trim() ?? ""
  const customerEmail = email?.trim() ?? ""
  const submitted = Boolean(orderCode && customerEmail)

  const { order, error } = submitted
    ? await lookupOrderStatus(orderCode, customerEmail)
    : { order: null, error: false }

  return (
    <div className="w-full flex justify-center px-8 py-12">
      <TrackOrder
        orderCode={orderCode}
        email={customerEmail}
        submitted={submitted}
        order={order}
        error={Boolean(error)}
      />
    </div>
  )
}
