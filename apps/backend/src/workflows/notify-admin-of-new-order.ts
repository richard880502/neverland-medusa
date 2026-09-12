/**
 * 新訂單成立時，另外寄一封簡短通知信給管理員自己（跟客人收的訂單確認信
 * 完全獨立，見 modules/neverland-admin-alert 的說明）。由
 * subscribers/order-placed.ts 在確認信／待付款信寄出後另外呼叫，兩者互不
 * 影響——這封信寄失敗或沒設定都不該讓客人那封訂單信跟著出問題，見該
 * subscriber 呼叫這個 workflow 時的 try/catch。
 *
 * fields 選法跟 send-order-confirmation.ts 同一個地雷、同一個解法：不要
 * 混著點名 items 底下的個別欄位，一律用 `items.*`。
 */

import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { sendAdminOrderAlertStep } from "./steps/send-admin-order-alert"

type WorkflowInput = {
  id: string
  isAwaitingPayment: boolean
}

export const notifyAdminOfNewOrderWorkflow = createWorkflow(
  "notify-admin-of-new-order",
  ({ id, isAwaitingPayment }: WorkflowInput) => {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: [
        "id",
        "display_id",
        "metadata",
        "email",
        "currency_code",
        "total",
        "items.*",
        "customer.*",
      ],
      filters: { id },
      options: {
        throwIfKeyNotFound: true,
      },
    })

    const alertData = transform({ orders, isAwaitingPayment }, (data) => {
      const order = data.orders[0]
      const orderCode =
        (order.metadata?.order_code as string | undefined) ?? String(order.display_id)
      const customerName = [order.customer?.first_name, order.customer?.last_name]
        .filter(Boolean)
        .join(" ")

      return {
        orderCode,
        total: order.total,
        currencyCode: order.currency_code,
        customerEmail: order.email,
        customerName: customerName || null,
        items: (order.items ?? []).filter(
          (item): item is NonNullable<typeof item> => item != null
        ),
        adminOrderUrl: `${process.env.MEDUSA_BACKEND_URL ?? ""}/app/orders/${order.id}`,
        isAwaitingPayment: data.isAwaitingPayment,
      }
    })

    const notification = sendAdminOrderAlertStep(alertData)

    return new WorkflowResponse(notification)
  }
)
