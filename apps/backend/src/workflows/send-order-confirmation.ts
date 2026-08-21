/**
 * 訂單成立後寄送確認信。由 subscribers/order-placed.ts 監聽 `order.placed`
 * 事件觸發。
 *
 * fields 全部是頂層欄位或用 `.* ` 萬用字元取整個關聯——**不要**把 items 底下
 * 的個別欄位（product_title／quantity／unit_price…）拆開列，那是已經實測
 * 驗證過的地雷：`query.graph()` 混合點名 OrderItem 與 OrderLineItem 兩張底層
 * 表各自才有的欄位時，會回傳沒有正確合併過的資料（quantity 變 undefined、
 * total 少算商品金額）。詳見
 * workflows/ecpay/get-order-by-merchant-trade-no.ts 檔案開頭的完整說明與
 * 已實測過的驗證記錄——這裡沿用同一個安全的欄位列法。
 */

import {
  createWorkflow,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  id: string
}

export const sendOrderConfirmationWorkflow = createWorkflow(
  "send-order-confirmation",
  ({ id }: WorkflowInput) => {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: [
        "id",
        "display_id",
        "metadata",
        "email",
        "currency_code",
        "total",
        "subtotal",
        "discount_total",
        "shipping_total",
        "tax_total",
        "items.*",
        "shipping_address.*",
        "shipping_methods.*",
        "customer.*",
      ],
      filters: { id },
      options: {
        throwIfKeyNotFound: true,
      },
    })

    const notification = when({ orders }, (data) => !!data.orders[0].email).then(
      () => {
        return sendNotificationStep([
          {
            to: orders[0].email!,
            channel: "email",
            template: "order-placed",
            data: {
              order: orders[0],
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
