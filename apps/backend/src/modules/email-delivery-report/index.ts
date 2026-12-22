import { Module } from "@medusajs/framework/utils"

import EmailDeliveryReportModuleService from "./service"

export const EMAIL_DELIVERY_REPORT = "email_delivery_report"

export default Module(EMAIL_DELIVERY_REPORT, {
  service: EmailDeliveryReportModuleService,
})
