/** 列出這筆訂單寄過的通知信，給訂單頁的「通知信」區塊用。 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { INotificationModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { EMAIL_DELIVERY_REPORT } from "../../../../../modules/email-delivery-report"
import type EmailDeliveryReportModuleService from "../../../../../modules/email-delivery-report/service"

/** 一筆訂單最多列出幾封信；送達結果也用同一個上限，不然會漏抓 */
const MAX_EMAILS = 50

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const notifications = req.scope.resolve<INotificationModuleService>(
    Modules.NOTIFICATION
  )

  const emails = await notifications.listNotifications(
    { channel: "email", resource_type: "order", resource_id: req.params.id },
    { take: MAX_EMAILS, order: { created_at: "DESC" } }
  )

  const reports = await req.scope
    .resolve<EmailDeliveryReportModuleService>(EMAIL_DELIVERY_REPORT)
    .listEmailDeliveryReports(
      { email_id: emails.flatMap(({ external_id }) => external_id ?? []) },
      { take: MAX_EMAILS }
    )
  const deliveries = new Map(
    reports.map(({ email_id, status }) => [email_id, status])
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
      delivery: deliveries.get(email.external_id ?? "") ?? null,
    })),
  })
}
