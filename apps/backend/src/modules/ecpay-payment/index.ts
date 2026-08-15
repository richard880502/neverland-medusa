import { ModuleProvider, Modules } from "@medusajs/framework/utils"

import EcpayPaymentProviderService from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [EcpayPaymentProviderService],
})
