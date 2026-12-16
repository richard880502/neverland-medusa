/**
 * 判斷一張訂單現在能不能建物流單，以及要送給綠界什麼內容。
 * 自動建單、排程重試、後台按鈕共用同一套判斷。
 */

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { decideCodLogistics } from "../../../modules/cod-payment/lib/decide-cod-logistics"
import { isCodOrder } from "../../../modules/cod-payment/lib/is-cod-order"
import { resolveLogisticsOrderInput } from "../../../modules/ecpay-logistics/lib/resolve-order-input"
import { getEcpayLogisticsContextForOrderWorkflow } from "../get-logistics-context-for-order"
import type { CreateEcpayLogisticsOrderInput } from "./submit-logistics-order"

export type LogisticsOrderInspection =
  | { state: "already_created" }
  /** 不是超商取貨，跟物流單無關 */
  | { state: "not_applicable" }
  /** 訂單目前不該出貨：取消、退款、還沒付款 */
  | { state: "blocked"; reason: string }
  /** 是超商取貨，但訂單資料不能用 */
  | { state: "invalid"; reason: string }
  | { state: "ready"; input: CreateEcpayLogisticsOrderInput }

export async function inspectOrderForLogistics(
  container: MedusaContainer,
  orderId: string,
  options: {
    /** 呼叫端已經確認付款（綠界付款通知，或先前確認過才有的重試） */
    paymentConfirmed: boolean
  }
): Promise<LogisticsOrderInspection> {
  const { result: context } =
    await getEcpayLogisticsContextForOrderWorkflow(container).run({
      input: { orderId },
    })

  if (context.alreadyCreatedId) {
    return { state: "already_created" }
  }

  if (await isCodOrder(container, orderId)) {
    if (context.orderCanceled) {
      return { state: "blocked", reason: "訂單已取消" }
    }

    const decision = decideCodLogistics({ isCod: true, context })
    return decision.action === "create"
      ? { state: "ready", input: { orderId, ...decision.input } }
      : { state: "invalid", reason: decision.reason }
  }

  const resolved = resolveLogisticsOrderInput(context)

  if (resolved.status === "not_applicable") {
    return { state: "not_applicable" }
  }

  if (context.orderCanceled) {
    return { state: "blocked", reason: "訂單已取消" }
  }

  if (resolved.status === "invalid") {
    return { state: "invalid", reason: resolved.reason }
  }

  const { captured, refunded } = await getPaidAmounts(container, orderId)

  if (captured > 0 && refunded >= captured) {
    return { state: "blocked", reason: "訂單已全額退款" }
  }

  if (!options.paymentConfirmed && captured <= 0) {
    return { state: "blocked", reason: "訂單還沒收到款項，收款後才能建立物流單" }
  }

  return { state: "ready", input: { orderId, ...resolved.input } }
}

async function getPaidAmounts(
  container: MedusaContainer,
  orderId: string
): Promise<{ captured: number; refunded: number }> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order_payment_collection",
      fields: ["payment_collection_id"],
      filters: { order_id: orderId },
    })
  const ids = data.map((row) => row.payment_collection_id)

  if (!ids.length) {
    return { captured: 0, refunded: 0 }
  }

  const collections = await container
    .resolve(Modules.PAYMENT)
    .listPaymentCollections({ id: ids })
  const sum = (key: "captured_amount" | "refunded_amount") =>
    collections.reduce((total, row) => total + Number(row[key] ?? 0), 0)

  return { captured: sum("captured_amount"), refunded: sum("refunded_amount") }
}
