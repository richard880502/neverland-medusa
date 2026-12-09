/**
 * 會員在「我的訂單」頁提出取消訂單的請求。
 *
 * 這一步**只登記請求＋通知管理員，不會真的取消訂單**。真正的取消（連同
 * 信用卡自動退款，見 ecpay-payment/service.ts 的 refundPayment()）只能靠
 * 管理員在 Medusa 後台親自對這張訂單按下原生的「Cancel order」才會執行
 * ——這是刻意的兩段式設計：會員只能「提出」，取消與退款只能由管理員的
 * 動作觸發，不會因為會員送出請求就自動發生。
 *
 * 直接寫 order.metadata 而不是另外開一張表：這個狀態只有兩個用途——
 * (1) 讓管理員在後台看得到「有人要求取消、什麼時候、為什麼」，
 * (2) 擋掉已經是取消狀態的訂單還能再送出請求——metadata 就足夠負擔這兩件
 * 事，不需要一張表追蹤生命週期（跟 assign-order-code.ts 直接寫 metadata
 * 記錄 order_code 是同一種判斷、同一個理由）。
 */

import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { INotificationModuleService, IOrderModuleService, Logger, MedusaContainer } from "@medusajs/framework/types"

export type RequestOrderCancellationInput = {
  orderId: string
  customerId: string
  reason?: string
}

export type RequestOrderCancellationResult = {
  requested_at: string
}

/**
 * 沿用 sync-order-to-erp.ts 的 notifyAdminOfSyncFailure 同一套作法：
 * Medusa 內建的 `@medusajs/medusa/notification-local` provider（channel
 * "feed"，`to: ""` 廣播給所有登入中的管理員），失敗只記 log、不往外拋——
 * 通知推送失敗不該讓「請求已經登記成功」這件事跟著回報失敗。
 */
async function notifyAdminOfCancellationRequest(
  container: MedusaContainer,
  orderId: string,
  orderCode: string | undefined,
  reason: string | undefined
): Promise<void> {
  try {
    const notificationModuleService = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    await notificationModuleService.createNotifications([
      {
        to: "",
        channel: "feed",
        template: "admin-ui",
        data: {
          title: "顧客要求取消訂單",
          description:
            `訂單 ${orderCode ?? orderId} 的顧客要求取消` +
            (reason ? `，原因：${reason}` : "（未附上原因）") +
            "。請至該訂單詳情頁確認後再決定是否取消——取消後會自動嘗試信用卡退款。",
        },
      },
    ])
  } catch (error) {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    logger.warn(
      `[request-order-cancellation] 推送後台通知失敗（order ${orderId}）：` +
        `${error instanceof Error ? error.message : String(error)}`
    )
  }
}

export const requestOrderCancellationStep = createStep(
  "request-order-cancellation",
  async (input: RequestOrderCancellationInput, { container }) => {
    const orderModuleService = container.resolve<IOrderModuleService>(Modules.ORDER)
    const order = await orderModuleService.retrieveOrder(input.orderId, {
      select: ["id", "status", "customer_id", "metadata"],
    })

    // 不區分「訂單不存在」跟「訂單存在但不是你的」，統一回同一種錯誤，
    // 避免會員拿別人的訂單 id 亂試探。
    if (order.customer_id !== input.customerId) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "找不到這筆訂單。")
    }

    if (order.status === "canceled") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "這筆訂單已經是取消狀態，無法再次提出取消請求。"
      )
    }

    const requestedAt = new Date().toISOString()

    await orderModuleService.updateOrders(input.orderId, {
      metadata: {
        ...order.metadata,
        cancellation_requested_at: requestedAt,
        cancellation_requested_reason: input.reason ?? null,
      },
    })

    const orderCode = order.metadata?.order_code as string | undefined
    await notifyAdminOfCancellationRequest(
      container,
      input.orderId,
      orderCode,
      input.reason
    )

    return new StepResponse({ requested_at: requestedAt })
  }
)
