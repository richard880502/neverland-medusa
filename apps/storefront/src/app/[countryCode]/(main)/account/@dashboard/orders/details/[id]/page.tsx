import { Metadata } from "next"
import { notFound } from "next/navigation"

import { listMyOrderStatuses } from "@lib/data/order-status"
import { retrieveOrder } from "@lib/data/orders"
import { getOrderCode } from "@lib/util/order-code"
import OrderDetailsTemplate from "@modules/order/templates/order-details-template"

type Props = {
  params: Promise<{ id: string }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  const order = await retrieveOrder(params.id).catch(() => null)

  if (!order) {
    notFound()
  }

  return {
    title: `訂單 ${getOrderCode(order)} - Neverland`,
    description: "查看訂單內容與配送進度。",
  }
}

export default async function OrderDetailPage(props: Props) {
  const params = await props.params
  const order = await retrieveOrder(params.id).catch(() => null)

  if (!order) {
    notFound()
  }

  const statuses = await listMyOrderStatuses([order.id])

  return (
    <OrderDetailsTemplate order={order} status={statuses[order.id] ?? null} />
  )
}
