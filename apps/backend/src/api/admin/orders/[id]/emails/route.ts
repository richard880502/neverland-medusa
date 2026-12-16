/** 列出這筆訂單寄過的通知信，給訂單頁的「通知信」區塊用。 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { INotificationModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const notifications = req.scope.resolve<INotificationModuleService>(
    Modules.NOTIFICATION
  )

  const emails = await notifications.listNotifications(
    { channel: "email", resource_type: "order", resource_id: req.params.id },
    { take: 50, order: { created_at: "DESC" } }
  )

  // 不回傳 data：裡面是整封信的內容
  res.json({
    emails: emails.map((email) => ({
      id: email.id,
      template: email.template,
      to: email.to,
      status: email.status,
      created_at: email.created_at,
      updated_at: (email as { updated_at?: unknown }).updated_at,
      is_resend: Boolean(email.original_notification_id),
    })),
  })
}
