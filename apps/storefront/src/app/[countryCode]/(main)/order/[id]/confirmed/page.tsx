import { lookupEcpayOrder } from "@lib/data/ecpay"
import { retrieveOrder } from "@lib/data/orders"
import EcpayOrderSummaryTemplate from "@modules/order/templates/ecpay-order-summary-template"
import OrderCompletedTemplate from "@modules/order/templates/order-completed-template"
import { Metadata } from "next"
import { notFound } from "next/navigation"

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ mtn?: string }>
}
export const metadata: Metadata = {
  title: "訂單已成立",
  description: "感謝您的訂購",
}

export default async function OrderConfirmedPage(props: Props) {
  const params = await props.params
  const { mtn } = await props.searchParams
  const order = await retrieveOrder(params.id).catch(() => null)

  // ECPay orders: the merchant trade number (from the return URL, or kept in
  // the payment data) gives the payment number for ATM / CVS / barcode.
  const payment = order?.payment_collections?.[0]?.payments?.[0]
  const paymentTradeNo = (payment?.data as Record<string, unknown> | undefined)
    ?.merchantTradeNo
  const tradeNo =
    mtn || (typeof paymentTradeNo === "string" ? paymentTradeNo : undefined)

  const lookup = tradeNo ? await lookupEcpayOrder(tradeNo) : null
  // Only trust the summary if it belongs to this order.
  const ecpay =
    lookup?.status === "found" && lookup.order.order_id === params.id
      ? lookup.order
      : null

  if (order) {
    return <OrderCompletedTemplate order={order} ecpay={ecpay} />
  }

  // Not signed in (guest): the Store API can't return the order, fall back to
  // the public summary.
  if (ecpay) {
    return <EcpayOrderSummaryTemplate ecpay={ecpay} />
  }

  return notFound()
}
