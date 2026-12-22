import { MedusaService } from "@medusajs/framework/utils"

import EmailDeliveryReport from "./models/email-delivery-report"

class EmailDeliveryReportModuleService extends MedusaService({
  EmailDeliveryReport,
}) {}

export default EmailDeliveryReportModuleService
