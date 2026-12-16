/**
 * 綠界超商取貨物流單第一次進到「已到店」（語意上等同「已出貨」，見
 * modules/ecpay-logistics/lib/status-semantics.ts 的說明）時寄的通知信。
 * 重用 send-order-shipped-email.ts 同一個 "order-shipped" 範本——內容
 * 概念完全一樣（「你的訂單出貨了」），只是這裡從 ecpay_logistics_order
 * 直接用 order_id 查訂單，不像那邊要從 fulfillment_id 反查（這裡的
 * order_id 是物流單自己表上就有的欄位，不需要繞一手）。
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

export const sendCvsArrivedEmailWorkflow = createWorkflow(
  "send-cvs-arrived-email",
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
        // 重建物流單會有新的寄貨編號，那是另一封信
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
