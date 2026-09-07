import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { sendOrderTransferRequestEmailWorkflow } from "../workflows/send-order-transfer-request-email"

/**
 * Medusa 內建的 `requestOrderTransferWorkflow`（`POST
 * /store/orders/:id/transfer/request` 底層邏輯）只會 emit 這個事件（見
 * node_modules/@medusajs/core-flows/dist/order/workflows/transfer/
 * request-order-transfer.js），完全不會自己寄信——跟 auth.password_reset／
 * auth.verification_requested 同一個模式，要自己接一個 subscriber。
 *
 * payload 形狀（同一份原始碼確認過）：{ id: order_id, order_change_id }。
 * 沒有直接帶 email／token，這兩樣東西要在 workflow 裡另外查
 * order_change 才拿得到，見 send-order-transfer-request-email.ts 檔頭說明。
 */
export default async function orderTransferRequestedHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  id: string
  order_change_id: string
}>) {
  await sendOrderTransferRequestEmailWorkflow(container).run({
    input: {
      id: data.id,
      order_change_id: data.order_change_id,
    },
  })
}

export const config: SubscriberConfig = {
  event: "order.transfer_requested",
}
