/**
 * 「訂單已出貨」通知信，由 subscribers/shipment-created.ts 監聽 Medusa 內建
 * 的 `shipment.created` 事件觸發（管理員在訂單詳情頁按下「Create
 * shipment」時 Medusa 核心會 emit 這個事件——見
 * @medusajs/utils/dist/core-flows/events.js 的 FulfillmentWorkflowEvents，
 * payload 只有 `{ id, no_notification }`，這裡的 `id` 是 fulfillment id，
 * 不是 order id）。
 *
 * ## 為什麼不是靠綠界物流狀態碼（RtnCode）觸發
 *
 * 這個商店的綠界 C2C 物流（超商取貨）目前是完全獨立的一張表
 * （ecpay_logistics_order），跟 Medusa 核心的 Fulfillment 模組沒有建立
 * 任何連結——建立物流單的 workflow（ecpay-logistics/create-logistics-order.ts）
 * 只呼叫綠界 API 跟寫自己的表，從來不碰 `Modules.FULFILLMENT`。而且
 * ecpay-logistics/lib/status.ts 的檔頭已經記錄過綠界自己的狀態碼文件會
 * 自相矛盾（同一個代碼在不同官方文件裡代表相反的意思），所以那個模組
 * 刻意不對狀態碼做任何語意判斷、不觸發任何後續動作——這裡沿用同一個
 * 判斷，不去猜哪個 RtnCode 代表「已出貨」。
 *
 * 這表示：這封信目前只會在管理員用 Medusa 原生的「Create shipment」
 * 動作（訂單詳情頁，需要先建立 fulfillment）標記出貨時寄出，綠界 C2C
 * 物流單本身狀態更新不會觸發這封信——這是目前這兩套系統沒有打通的已知
 * 限制，不是這裡的判斷失誤。
 *
 * ## 追蹤號碼
 *
 * 綠界物流的追蹤號碼（cvs_payment_no）目前也沒有寫回
 * `fulfillment.labels`，多數情況下這裡查到的 labels 會是空的——見
 * emails/order-shipped.tsx 的說明，版面設計成「有才顯示」。
 *
 * fields 選法沿用 send-order-confirmation.ts 同一個地雷、同一個解法：
 * 不要混著點名 items 底下的個別欄位，一律用 `items.*`。
 */

import { buildTrackOrderLink } from "../lib/customer-links"
import { createWorkflow, transform, when, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  fulfillmentId: string
}

export const sendOrderShippedEmailWorkflow = createWorkflow(
  "send-order-shipped-email",
  ({ fulfillmentId }: WorkflowInput) => {
    // 從 fulfillment 這一側查，往上帶出 order——`order` 實體的可過濾欄位
    // 不支援巢狀關聯（`FilterableOrderProps` 只開放 id/customer_id/
    // region_id/sales_channel_id/created_at/updated_at/status，這個專案
    // 已經在別的地方反覆確認過同一件事），沒辦法直接用
    // `filters: { fulfillments: { id } }` 查 order；改成查 fulfillment
    // 實體本身（用 id 過濾，這個一定支援），透過它的 `order.*` 關聯欄位
    // 一次把訂單資料帶出來。
    const { data: fulfillments } = useQueryGraphStep({
      entity: "fulfillment",
      fields: [
        "id",
        "labels.*",
        "order.id",
        "order.display_id",
        "order.metadata",
        "order.email",
        "order.items.*",
        "order.customer.*",
      ],
      filters: { id: fulfillmentId },
      options: {
        throwIfKeyNotFound: true,
      },
    })

    // `transform()` 的回呼跑在 workflow 定義時期，裡面 throw 不會變成真正
    // 的 workflow 失敗（這個專案自己的 eslint 規則
    // @medusajs/no-throw-in-transform 已經擋過一次）——fulfillment 理論上
    // 一定屬於某張訂單，但 TypeScript 看到的關聯型別仍是可能 null，這裡
    // 不用 throw，改成把「有沒有訂單」也變成 transform 輸出的一部分，
    // 交給下面的 when-then 一起判斷要不要寄信。
    const emailData = transform({ fulfillments }, (data) => {
      const fulfillment = data.fulfillments[0]
      const order = fulfillment.order

      if (!order) {
        return { order: null as null, orderCode: null, customerName: null, trackingNumbers: [] as string[], trackOrderUrl: "" }
      }

      const orderCode =
        (order.metadata?.order_code as string | undefined) ?? order.display_id

      const customerName = [order.customer?.first_name, order.customer?.last_name]
        .filter(Boolean)
        .join(" ")

      const trackingNumbers = (fulfillment.labels ?? [])
        .map((label) => label?.tracking_number)
        .filter((value): value is string => Boolean(value))

      return {
        order,
        orderCode,
        customerName: customerName || null,
        trackingNumbers,
        trackOrderUrl: order.email
          ? buildTrackOrderLink(String(orderCode), order.email)
          : "",
      }
    })

    const emailKey = transform(
      { fulfillmentId },
      (data) => `order-shipped:${data.fulfillmentId}`
    )

    const notification = when(
      { emailData },
      (data) => !!data.emailData.order && !!data.emailData.order.email
    ).then(
      () => {
        return sendNotificationStep([
          {
            to: emailData.order!.email!,
            channel: "email",
            template: "order-shipped",
            idempotency_key: emailKey,
            resource_id: emailData.order!.id,
            resource_type: "order",
            data: {
              orderCode: emailData.orderCode,
              customerName: emailData.customerName,
              items: emailData.order!.items,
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
