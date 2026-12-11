import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { isBankTransferOrder } from "../modules/bank-transfer-payment/lib/is-bank-transfer-order"
import { syncOrderToErpWorkflow } from "../workflows/neverland-erp-sync/sync-order-to-erp"

export default async function paymentCapturedErpSyncHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const { data: payments } = await query.graph({
    entity: "payment",
    fields: ["id", "payment_collection_id"],
    filters: { id: data.id },
  })
  const paymentCollectionId = payments[0]?.payment_collection_id
  if (!paymentCollectionId) return
  const { data: links } = await query.graph({
    entity: "order_payment_collection",
    fields: ["order.id"],
    filters: { payment_collection_id: paymentCollectionId },
  })
  const orderId = links[0]?.order?.id
  if (!orderId || !(await isBankTransferOrder(container, orderId))) return
  const { result } = await syncOrderToErpWorkflow(container).run({ input: { order_id: orderId } })
  if (result.status === "failed") {
    logger.error(`[payment-captured-erp-sync] order=${orderId} ${result.reason ?? "同步失敗"}`)
  }
}

export const config: SubscriberConfig = { event: "payment.captured" }
