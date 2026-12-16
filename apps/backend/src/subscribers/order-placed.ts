import type {
  INotificationModuleService,
  IPaymentModuleService,
  Logger,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { assignOrderCodeWorkflow } from "../workflows/assign-order-code"
import { notifyAdminOfNewOrderWorkflow } from "../workflows/notify-admin-of-new-order"
import { sendAwaitPaymentEmailWorkflow } from "../workflows/send-await-payment-email"
import { sendOrderConfirmationWorkflow } from "../workflows/send-order-confirmation"
import { resolvePaymentSessionStatus } from "../modules/ecpay-payment/lib/payment-session-data"

const ECPAY_PROVIDER_ID = "pp_ecpay_ecpay"

/**
 * `order.placed` 現在不保證等於「已經付款完成」——ATM／CVS／BARCODE 這類
 * 非同步付款方式取號成功時就會提早建立訂單（見
 * ecpay-payment/service.ts 的 authorizePayment() 與
 * api/ecpay/callback/route.ts 的 payment_info 分支），這時候訂單根本還沒
 * 真的收到錢。若這裡照舊無條件寄「訂單確認」信，客人會在還沒繳費的時候
 * 收到一封聽起來像已經完成的信——這裡依付款狀態分流：待付款寄「請完成
 * 付款」信（帶虛擬帳號／繳費代碼），其餘情況（信用卡等直接授權成功）
 * 維持原本的訂單確認信。
 *
 * ⚠️ 判斷「是否待付款」**不能**查 `order.payment_status`（在真實 staging
 * 環境用真的 ATM 結帳測過才發現的地雷：那是計算欄位，見
 * node_modules/@medusajs/core-flows/dist/order/utils/aggregate-status.js
 * 的 getLastPaymentStatus()，要吃 payment_collections 關聯資料現算，對
 * entity: "order" 頂層查詢直接點名 "payment_status" 這個欄位名稱不會觸發
 * 計算，只會拿到 undefined——這裡曾經因為這個地雷，讓每一筆非同步付款
 * 訂單都寄出錯誤的「訂單確認」信，客人在還沒繳費的時候就收到聽起來像
 * 已經付款完成的信件，詳見 order-lookup.ts 的 resolveOrderPaymentStatus()
 * 同一個地雷的說明）。改成直接查這筆訂單對應的 ECPay payment session，
 * 用跟 authorizePayment() 判斷 pending_authorization 同一套邏輯
 * （resolvePaymentSessionStatus）來決定，這樣兩邊的判斷來源才會一致。
 *
 * 真正付款完成後，`order.placed` 不會再觸發第二次（這個事件只在訂單
 * *建立*時發生一次)，所以「付款完成，感謝購物」的那封信改在
 * api/ecpay/callback/route.ts 的付款完成分支手動觸發
 * sendOrderConfirmationWorkflow，不是靠這裡的事件。
 */
export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

  // 兩封信（訂單確認／請完成付款）都要顯示對外編號，在分流之前先確保
  // 訂單已經有這組編號。
  const { result: orderCode } = await assignOrderCodeWorkflow(container).run({
    input: { id: data.id },
  })

  // 先寫入後台鈴鐺，避免管理員郵件的 SMTP 連線拖延站內通知。
  try {
    const notifications = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    await notifications.createNotifications({
      to: "",
      channel: "feed",
      template: "admin-ui",
      trigger_type: "order.placed",
      resource_id: data.id,
      resource_type: "order",
      idempotency_key: `new-order-feed:${data.id}`,
      data: {
        title: "新訂單成立",
        description: `訂單 ${orderCode} 已成立，可用此編號在後台訂單列表搜尋。`,
      },
    })
  } catch (error) {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    logger.warn(
      `[order-placed] 推送新訂單後台通知失敗（order ${data.id}）：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  const { data: orderPaymentCollections } = await query.graph({
    entity: "order_payment_collection",
    fields: ["payment_collection_id"],
    filters: { order_id: data.id },
  })

  const paymentCollectionId =
    orderPaymentCollections[0]?.payment_collection_id

  const sessions = paymentCollectionId
    ? await paymentModule.listPaymentSessions({
        payment_collection_id: paymentCollectionId,
        provider_id: ECPAY_PROVIDER_ID,
      })
    : []

  const sessionData = sessions[0]?.data as Record<string, unknown> | undefined
  const isAwaitingPayment =
    resolvePaymentSessionStatus(sessionData) === "pending_authorization"

  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  // 客人的信先寄，管理員通知最後：後者走另一台 SMTP，連不上時要等到逾時，
  // 不該讓客人跟著等。兩者互不影響，其中一個失敗另一個照寄。
  try {
    if (isAwaitingPayment) {
      await sendAwaitPaymentEmailWorkflow(container).run({
        input: { id: data.id },
      })
    } else {
      await sendOrderConfirmationWorkflow(container).run({
        input: { id: data.id },
      })
    }
  } catch (error) {
    logger.error(
      `[order-placed] 客人的訂單信沒有寄出，也沒有留下可補寄的紀錄（order ${data.id}）：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  try {
    await notifyAdminOfNewOrderWorkflow(container).run({
      input: { id: data.id, isAwaitingPayment },
    })
  } catch (error) {
    logger.warn(
      `[notify-admin-of-new-order] 新訂單管理員通知失敗（order ${data.id}）：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
