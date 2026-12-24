/**
 * 超商取貨訂單的「已出貨」通知信：綠界回報包裹已交給超商、而且出貨是系統自動
 * 標記的時候寄一次（什麼時候寄由 sync-order-fulfillment.ts 決定，這裡只負責寄）。
 * 店家手動標記寄出時走的是 send-order-shipped-email.ts，兩封用同一個
 * "order-shipped" 範本。
 *
 * fields 選法沿用同一個地雷、同一個解法：不要混著點名 items 底下的
 * 個別欄位，一律用 `items.*`。
 */

import { buildTrackOrderLink } from "../../lib/customer-links"
import { createWorkflow, transform, when, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { sendNotificationStep } from "../steps/send-notification"

type WorkflowInput = {
  orderId: string
  cvsPaymentNo?: string | null
}

export const sendCvsShippedEmailWorkflow = createWorkflow(
  "send-cvs-shipped-email",
  ({ orderId, cvsPaymentNo }: WorkflowInput) => {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: ["id", "display_id", "metadata", "email", "items.*", "customer.*"],
      filters: { id: orderId },
      options: {
        throwIfKeyNotFound: true,
      },
    })

    const emailData = transform({ orders, cvsPaymentNo }, (data) => {
      const order = data.orders[0]
      const orderCode =
        (order.metadata?.order_code as string | undefined) ?? order.display_id
      const customerName = [order.customer?.first_name, order.customer?.last_name]
        .filter(Boolean)
        .join(" ")

      return {
        order,
        // 重建物流單會有新的寄貨編號，那是另一封信。key 的開頭沿用舊名，改了會讓寄過的訂單再收到一次
        emailKey: `cvs-arrived:${order.id}:${data.cvsPaymentNo ?? ""}`,
        orderCode,
        customerName: customerName || null,
        trackingNumbers: data.cvsPaymentNo ? [data.cvsPaymentNo] : [],
        trackOrderUrl: order.email
          ? buildTrackOrderLink(String(orderCode), order.email)
          : "",
      }
    })

    const notification = when({ emailData }, (data) => !!data.emailData.order.email).then(
      () => {
        return sendNotificationStep([
          {
            to: emailData.order.email!,
            channel: "email",
            template: "order-shipped",
            idempotency_key: emailData.emailKey,
            resource_id: emailData.order.id,
            resource_type: "order",
            data: {
              orderCode: emailData.orderCode,
              customerName: emailData.customerName,
              items: emailData.order.items,
              trackingNumbers: emailData.trackingNumbers,
              trackOrderUrl: emailData.trackOrderUrl,
            },
          },
        ])
      }
    )

    return new WorkflowResponse({
      notification,
    })
  }
)
