/**
 * 送出客人信件的 step，所有通知信 workflow 共用。
 *
 * 每封信都要帶 `idempotency_key`（同一封信固定同一個值）才會自動補寄；沒帶的
 * 信（例如庫存通知）只寄一次。寄送失敗不會讓 workflow 失敗，見
 * lib/email-delivery.ts。
 */

import type { CreateNotificationDTO } from "@medusajs/framework/types"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { deliverEmails } from "./lib/email-delivery"

export const sendNotificationStep = createStep(
  "send-notification",
  async (data: CreateNotificationDTO[], { container }) =>
    new StepResponse(await deliverEmails(container, data))
)
