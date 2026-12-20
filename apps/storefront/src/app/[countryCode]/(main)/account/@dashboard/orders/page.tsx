import { Metadata } from "next"

import OrderOverview from "@modules/account/components/order-overview"
import { notFound } from "next/navigation"
import { listOrders } from "@lib/data/orders"
import { listMyOrderStatuses } from "@lib/data/order-status"
import Divider from "@modules/common/components/divider"
import TransferRequestForm from "@modules/account/components/transfer-request-form"
import AccountPageHeader from "@modules/account/components/page-header"

export const metadata: Metadata = {
  title: "訂單紀錄 - Neverland",
  description: "檢視您過去的訂單紀錄。",
}

export default async function Orders() {
  // This slot also renders for logged-out visitors (the layout shows @login
  // instead), so a failed lookup must not throw and log an error.
  const orders = await listOrders().catch(() => null)

  if (!orders) {
    notFound()
  }

  const statuses = await listMyOrderStatuses(orders.map((order) => order.id))

  return (
    <div className="w-full" data-testid="orders-page-wrapper">
      <AccountPageHeader
        title="訂單紀錄"
        description="檢視您過去的訂單與出貨狀態。如需退換貨，請參考退換貨政策並聯絡客服。"
      />
      <div>
        <OrderOverview orders={orders} statuses={statuses} />
        <Divider className="mb-8 mt-8" />
        <TransferRequestForm />
      </div>
    </div>
  )
}
