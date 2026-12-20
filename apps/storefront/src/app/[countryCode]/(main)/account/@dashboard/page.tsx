import { Metadata } from "next"

import Overview from "@modules/account/components/overview"
import { notFound } from "next/navigation"
import { retrieveCustomer } from "@lib/data/customer"
import { listOrders } from "@lib/data/orders"
import { listMyOrderStatuses } from "@lib/data/order-status"

export const metadata: Metadata = {
  title: "我的帳號 - Neverland",
  description: "檢視您的帳號活動總覽。",
}

export default async function OverviewTemplate() {
  const customer = await retrieveCustomer().catch(() => null)
  const orders = (await listOrders().catch(() => null)) || null
  const statuses = await listMyOrderStatuses(
    (orders ?? []).map((order) => order.id)
  )

  if (!customer) {
    notFound()
  }

  return <Overview customer={customer} orders={orders} statuses={statuses} />
}
