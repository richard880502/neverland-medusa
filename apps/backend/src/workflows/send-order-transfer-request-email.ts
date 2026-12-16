/**
 * 寄送「訂單認領確認」通知信。由 subscribers/order-transfer-requested.ts
 * 監聽 Medusa 內建的 `order.transfer_requested` 事件觸發——那個事件
 * （`@medusajs/core-flows` 的 `requestOrderTransferWorkflow` emit 出來的）
 * 一樣不會自己寄信，這是唯一的寄信管道，跟 auth.password_reset／
 * auth.verification_requested 是同一個模式。
 *
 * 事件 payload 只有 `{ id: order_id, order_change_id }`，沒有直接帶 email
 * 或 token——這兩樣東西存在這次 order_change 底下 `TRANSFER_CUSTOMER` 這個
 * action 的 `details` 裡（`{ token, original_email }`，見
 * node_modules/@medusajs/core-flows/dist/order/workflows/transfer/
 * request-order-transfer.js）。查詢 order_change 的寫法直接照抄 Medusa 自己
 * `acceptOrderTransferWorkflow` 的作法（同一個目錄下的
 * accept-order-transfer.js）——這是整個依賴樹裡唯一查過 order_change 的
 * 先例。
 *
 * `original_email` 是訂單「當初結帳用的 email」，不是提出認領要求的會員的
 * email——信要寄去那個舊信箱，讓原本的訪客（不需要登入）核准這次移轉。
 */

import { buildAcceptOrderTransferLink } from "../lib/customer-links"
import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { ChangeActionType } from "@medusajs/framework/utils"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  id: string
  order_change_id: string
}

type TransferOrderChangeAction = {
  action: string
  details: Record<string, unknown> | null
}

type TransferOrderChange = {
  id: string
  actions: TransferOrderChangeAction[]
}

export const sendOrderTransferRequestEmailWorkflow = createWorkflow(
  "send-order-transfer-request-email",
  ({ id, order_change_id }: WorkflowInput) => {
    const { data: orderChanges } = useQueryGraphStep({
      entity: "order_change",
      fields: ["id", "actions.action", "actions.details"],
      filters: { id: order_change_id },
    })

    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: ["id", "metadata"],
      filters: { id },
    }).config({ name: "order-query" })

    const emailData = transform({ orderChanges, orders, id, order_change_id }, (data) => {
      const orderChange = (data.orderChanges[0] ?? null) as TransferOrderChange | null
      const transferAction = orderChange?.actions.find(
        (action) => action.action === ChangeActionType.TRANSFER_CUSTOMER
      )
      const token = transferAction?.details?.token as string | undefined
      const originalEmail = transferAction?.details?.original_email as
        | string
        | undefined
      const orderCode =
        (data.orders[0]?.metadata?.order_code as string | undefined) ??
        data.id

      return {
        emailKey: `order-transfer:${data.order_change_id}`,
        to: originalEmail,
        orderCode,
        acceptUrl: token
          ? buildAcceptOrderTransferLink(data.id, token)
          : "",
      }
    })

    const notification = when(
      { emailData },
      (data) => !!data.emailData.to && !!data.emailData.acceptUrl
    ).then(() => {
      return sendNotificationStep([
        {
          to: emailData.to!,
          channel: "email",
          template: "order-transfer-request",
          idempotency_key: emailData.emailKey,
          resource_id: id,
          resource_type: "order",
          data: {
            orderCode: emailData.orderCode,
            acceptUrl: emailData.acceptUrl,
          },
        },
      ])
    })

    return new WorkflowResponse({
      notification,
    })
  }
)
