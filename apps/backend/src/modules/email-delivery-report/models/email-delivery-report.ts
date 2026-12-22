import { model } from "@medusajs/framework/utils"

import { DELIVERY_STATUSES } from "../lib/resend-event"

/**
 * 一封信寄出之後的結果，由 Resend 的 webhook 回報。
 *
 * 不寫進 Medusa 的 notification 表：通知可能比信件編號存好還早到，而且那張表
 * 的內容會在補寄時重寫。這裡用 Resend 的編號當 key，先到先存。
 */
const EmailDeliveryReport = model.define("email_delivery_report", {
  id: model.id({ prefix: "emrep" }).primaryKey(),
  /** Resend 的信件編號，等於 notification.external_id */
  email_id: model.text().unique(),
  status: model.enum([...DELIVERY_STATUSES]),
  /** 事件發生的時間，用來擋掉重送和順序顛倒的舊事件 */
  reported_at: model.dateTime(),
})

export default EmailDeliveryReport
