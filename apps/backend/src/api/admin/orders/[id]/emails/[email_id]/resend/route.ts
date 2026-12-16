/** 後台手動重寄一封通知信。規則見 workflows/steps/resend-order-email.ts。 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { resendOrderEmailWorkflow } from "../../../../../../../workflows/resend-order-email"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const { result } = await resendOrderEmailWorkflow(req.scope).run({
    input: { order_id: req.params.id, email_id: req.params.email_id },
  })

  res.json(result)
}
