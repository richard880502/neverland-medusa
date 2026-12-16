import type { CreateNotificationDTO } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import {
  deliverEmails,
  EMAIL_CHANNEL,
  type EmailNotification,
  resolveNotifications,
  retryEmail,
} from "./lib/email-delivery"

export type ResendOrderEmailInput = { order_id: string; email_id: string }

export const resendOrderEmailStep = createStep(
  "resend-order-email",
  async ({ order_id, email_id }: ResendOrderEmailInput, { container }) => {
    const notifications = resolveNotifications(container)

    // 用訂單一起查，避免拿別張訂單或密碼重設信的 id 來重寄
    const [email] = (await notifications.listNotifications({
      id: email_id,
      channel: EMAIL_CHANNEL,
      resource_type: "order",
      resource_id: order_id,
    } as Parameters<typeof notifications.listNotifications>[0])) as EmailNotification[]

    if (!email) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "這筆訂單沒有這封通知信"
      )
    }

    if (email.status === "pending") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "這封信正在寄送中，請稍後再試"
      )
    }

    // 沒寄成功的信：更新原本那一筆，排程才不會之後又補寄一次
    if (email.status === "failure") {
      return new StepResponse({ status: await retryEmail(container, email) })
    }

    // 已經寄成功的信：這次是要客人真的再收到一封，所以是新紀錄、新的 key
    const idempotency_key = `resend:${email.id}:${Date.now()}`

    await deliverEmails(container, [
      {
        to: email.to,
        channel: email.channel,
        template: email.template,
        data: email.data,
        trigger_type: "admin.resend",
        resource_id: email.resource_id,
        resource_type: email.resource_type,
        original_notification_id: email.original_notification_id ?? email.id,
        idempotency_key,
      } as CreateNotificationDTO,
    ])

    const [resent] = await notifications.listNotifications({
      idempotency_key,
    } as Parameters<typeof notifications.listNotifications>[0])

    return new StepResponse({ status: resent.status })
  }
)
