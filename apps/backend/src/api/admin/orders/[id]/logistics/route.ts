/** 訂單頁「綠界物流資訊」區塊：物流單的建立進度，以及手動建立。 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { ECPAY_LOGISTICS } from "../../../../../modules/ecpay-logistics"
import type EcpayLogisticsModuleService from "../../../../../modules/ecpay-logistics/service"
import { createLogisticsForOrderWorkflow } from "../../../../../workflows/ecpay-logistics/create-logistics-for-order"
import { inspectOrderForLogistics } from "../../../../../workflows/ecpay-logistics/lib/inspect-order"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const [attempt] = await req.scope
    .resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
    .listEcpayLogisticsAttempts({ order_id: req.params.id })
  const inspection = await inspectOrderForLogistics(req.scope, req.params.id, {
    paymentConfirmed: Boolean(attempt),
  })

  res.json({
    can_create: inspection.state === "ready",
    reason: "reason" in inspection ? inspection.reason : null,
    attempt: attempt
      ? {
          status: attempt.status,
          attempts: attempt.attempts,
          last_error: attempt.last_error,
          last_attempt_at: attempt.last_attempt_at,
          next_attempt_at: attempt.next_attempt_at,
        }
      : null,
  })
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const { result } = await createLogisticsForOrderWorkflow(req.scope).run({
    input: { orderId: req.params.id, trigger: "admin" },
  })

  res.json(result)
}
