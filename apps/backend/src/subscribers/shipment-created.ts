import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { sendOrderShippedEmailWorkflow } from "../workflows/send-order-shipped-email"

/**
 * Medusa 內建事件，管理員在訂單詳情頁對某個 fulfillment 按下「Create
 * shipment」時 emit（見 @medusajs/core-flows 的
 * createOrderShipmentWorkflow）。Payload 只有
 * `{ id, no_notification }`——`id` 是 fulfillment id，不是 order id，
 * 見 send-order-shipped-email.ts 開頭的完整說明（含「為什麼不是靠綠界
 * 物流狀態碼觸發」）。
 *
 * `no_notification`：後台「Create shipment」對話框有一個「Send
 * notifications」開關，關掉時這裡會是 `true`——尊重這個選擇，管理員
 * 主動關掉通知就不寄信。
 */
export default async function shipmentCreatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string; no_notification?: boolean }>) {
  if (data.no_notification) {
    return
  }

  await sendOrderShippedEmailWorkflow(container).run({
    input: { fulfillmentId: data.id },
  })
}

export const config: SubscriberConfig = {
  event: "shipment.created",
}
