import { Module } from "@medusajs/framework/utils"

import EcpayPaymentAttemptsModuleService from "./service"

export const ECPAY_PAYMENT_ATTEMPTS = "ecpay_payment_attempts"

export default Module(ECPAY_PAYMENT_ATTEMPTS, {
  service: EcpayPaymentAttemptsModuleService,
})
