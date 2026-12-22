/**
 * 記下一封信的送達結果；客人確定收不到時，提醒店家改用電話聯絡。
 */

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { notifyStaff } from "../../lib/notify-staff"
import { EMAIL_DELIVERY_REPORT } from "../../modules/email-delivery-report"
import {
  isNewerReport,
  isUndeliverable,
  type DeliveryReport,
} from "../../modules/email-delivery-report/lib/resend-event"
import type EmailDeliveryReportModuleService from "../../modules/email-delivery-report/service"
import { resolveNotifications } from "./lib/email-delivery"

/** unknown-email：收不到，但找不到這封信的寄送紀錄 */
export type RecordEmailDeliveryResult = "recorded" | "unknown-email"

export const recordEmailDeliveryStep = createStep(
  "record-email-delivery",
  async (report: DeliveryReport, { container }) => {
    const reports = container.resolve<EmailDeliveryReportModuleService>(
      EMAIL_DELIVERY_REPORT
    )
    const [saved] = await reports.listEmailDeliveryReports({
      email_id: report.email_id,
    })
    const values = {
      email_id: report.email_id,
      status: report.status,
      reported_at: new Date(report.reported_at),
    }

    if (!saved) {
      await reports.createEmailDeliveryReports(values)
    } else if (isNewerReport(report.reported_at, saved)) {
      await reports.updateEmailDeliveryReports({ id: saved.id, ...values })
    }

    if (!isUndeliverable(report.status)) {
      return new StepResponse<RecordEmailDeliveryResult>("recorded")
    }

    // 就算結果之前存過也要往下走：上一次可能存好了結果，但還找不到寄送紀錄
    const [email] = await resolveNotifications(container).listNotifications({
      external_id: report.email_id,
    } as never)
    if (!email) {
      return new StepResponse<RecordEmailDeliveryResult>("unknown-email")
    }

    if (email.resource_type === "order" && email.resource_id) {
      const {
        data: [order],
      } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "order",
        fields: ["id", "display_id", "metadata"],
        filters: { id: email.resource_id },
      })
      const orderCode =
        order?.metadata?.order_code ?? order?.display_id ?? ""
      await notifyStaff(container, {
        key: `email-undeliverable:${email.id}`,
        triggerType: "email.undeliverable",
        resourceId: email.resource_id,
        resourceType: "order",
        title: "客人收不到通知信",
        description: `訂單 ${orderCode} 的通知信送不到客人的信箱。請用電話聯絡客人，並確認 Email 有沒有打錯。`,
      })
    }

    return new StepResponse<RecordEmailDeliveryResult>("recorded")
  }
)
