import type {
  FilterableNotificationProps,
  Logger,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import {
  EMAIL_RETRY_WINDOW_MS,
  shouldAlertStaff,
  shouldRetryEmail,
} from "../../lib/email-retry-policy"
import {
  EMAIL_CHANNEL,
  type EmailNotification,
  resolveNotifications,
  retryEmail,
} from "./lib/email-delivery"

const MAX_PER_RUN = 50
// Resend 有每秒請求數上限，一次不要送太多
const CONCURRENCY = 3

type RetryResult = { retried: number; sent: number; failed: number }

export const retryFailedEmailsStep = createStep(
  "retry-failed-emails",
  async (_: void, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const notifications = resolveNotifications(container)
    const now = new Date()

    // status 可以過濾，只是官方型別沒有列出
    const filters = {
      channel: EMAIL_CHANNEL,
      status: ["failure", "pending"],
      created_at: {
        $gte: new Date(now.getTime() - EMAIL_RETRY_WINDOW_MS).toISOString(),
      },
    } as FilterableNotificationProps

    const unsent = (await notifications.listNotifications(filters, {
      take: 1000,
      order: { created_at: "ASC" },
    })) as EmailNotification[]
    const due = unsent
      .filter((email) => shouldRetryEmail(email, now))
      .slice(0, MAX_PER_RUN)

    const result: RetryResult = { retried: due.length, sent: 0, failed: 0 }

    const retryOne = async (email: EmailNotification) => {
      try {
        if ((await retryEmail(container, email)) === "success") {
          result.sent++
          return
        }
      } catch (error) {
        logger.error(
          `[retry-failed-emails] 補寄 ${email.id} 時發生錯誤：${
            error instanceof Error ? error.message : String(error)
          }`
        )
      }

      result.failed++

      if (!shouldAlertStaff(email, now)) {
        return
      }

      const isOrder = email.resource_type === "order" && email.resource_id

      // 同一封信固定同一個 key，鈴鐺只會提醒一次。內容不放客人的信箱。
      await notifications
        .createNotifications({
          to: "",
          channel: "feed",
          template: "admin-ui",
          trigger_type: "email.failed",
          resource_id: email.resource_id,
          resource_type: email.resource_type,
          idempotency_key: `email-failed:${email.id}`,
          data: {
            title: "有一封客人的信寄不出去",
            description: isOrder
              ? `訂單 ${describeOrder(email)} 的通知信超過 30 分鐘還沒寄出，系統會繼續嘗試到滿 24 小時。可以到訂單頁的「通知信」查看或重寄。`
              : "通知信超過 30 分鐘還沒寄出，系統會繼續嘗試到滿 24 小時。",
          },
        })
        .catch((error: unknown) =>
          logger.warn(
            `[retry-failed-emails] 推送後台提醒失敗：${
              error instanceof Error ? error.message : String(error)
            }`
          )
        )
    }

    for (let i = 0; i < due.length; i += CONCURRENCY) {
      await Promise.all(due.slice(i, i + CONCURRENCY).map(retryOne))
    }

    return new StepResponse(result)
  }
)

/** 信件內容裡的對外訂單編號，各範本放的位置不同 */
function describeOrder(email: EmailNotification): string {
  const data = (email.data ?? {}) as {
    orderCode?: string | number
    order?: {
      display_id?: string | number
      metadata?: { order_code?: string } | null
    }
  }

  return String(
    data.orderCode ??
      data.order?.metadata?.order_code ??
      data.order?.display_id ??
      email.resource_id
  )
}
