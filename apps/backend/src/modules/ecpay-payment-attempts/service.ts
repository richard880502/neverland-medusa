import { MedusaService } from "@medusajs/framework/utils"

import EcpayPaymentAttempt from "./models/payment-attempt"

class EcpayPaymentAttemptsModuleService extends MedusaService({
  EcpayPaymentAttempt,
}) {}

export default EcpayPaymentAttemptsModuleService
