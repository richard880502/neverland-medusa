/**
 * 寄出庫存警示信（低庫存示警／售完通知）。由
 * subscribers/inventory-level-updated.ts 監聽 `inventory-level.updated`
 * 事件、判斷是否真的跨越門檻後才呼叫——這個 workflow 本身只負責寄信，
 * 不做門檻判斷（那件事需要讀 inventory item 的 metadata 決定要不要寄，
 * 屬於「有沒有副作用」的判斷，寄信本身才是需要走 workflow/step 的
 * mutation，見 send-order-confirmation.ts 同樣的分工）。
 */

import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  to: string
  level: "low" | "out"
  product: {
    title: string
    variant_title?: string | null
    thumbnail?: string | null
  }
  available_quantity: number
  threshold: number
  admin_url?: string | null
}

export const sendStockAlertWorkflow = createWorkflow(
  "send-stock-alert",
  (input: WorkflowInput) => {
    const notification = sendNotificationStep([
      {
        to: input.to,
        channel: "email",
        template: "stock-alert",
        data: {
          level: input.level,
          product: input.product,
          available_quantity: input.available_quantity,
          threshold: input.threshold,
          admin_url: input.admin_url,
        },
      },
    ])

    return new WorkflowResponse({
      notification,
    })
  }
)
