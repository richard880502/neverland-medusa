/**
 * 前台用來渲染結帳付款選項的清單。
 *
 * 回傳的 `value` 就是建立 payment session 時要放進 `data.payment_method` 的值：
 *
 *   POST /store/payment-collections/{id}/payment-sessions
 *   { "provider_id": "pp_ecpay_ecpay", "data": { "payment_method": "ATM" } }
 *
 * 為什麼要有這個端點：付款方式的白名單、顯示名稱與繳費期限都在後端
 * （程式碼白名單 + 後台設定），前台若自己寫死一份，兩邊遲早會不一致 ——
 * 最糟的情況是前台顯示了一個綠界那端其實沒開通的付款方式。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { listEcpayPaymentMethodsWorkflow } from "../../../../workflows/ecpay/list-payment-methods"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const { result } = await listEcpayPaymentMethodsWorkflow(req.scope).run({})

  res.json({ payment_methods: result })
}
