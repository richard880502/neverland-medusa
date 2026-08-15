/**
 * 前台付款完成頁用來顯示 ATM 虛擬帳號／超商繳費條碼的端點。
 *
 *   GET /store/ecpay/payment-info?payment_session_id=payses_xxx
 *
 * ATM 與超商條碼是非同步付款：客人送出訂單後只會拿到繳費資訊，真正付款是
 * 之後的事。繳費資訊由綠界的**取號通知**送到 /ecpay/callback，寫進 payment
 * session 的 data，前台再從這裡讀出來顯示。
 *
 * 取號通知可能比消費者的瀏覽器導回還晚到，所以 `payment_info` 為 null 是
 * 正常情況，前台應該輪詢或提示「繳費資訊產生中」，而不是視為錯誤。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { getEcpayPaymentInfoWorkflow } from "../../../../workflows/ecpay/get-payment-info"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const sessionId = req.query.payment_session_id

  if (typeof sessionId !== "string" || !sessionId.startsWith("payses_")) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "缺少有效的 payment_session_id 查詢參數（格式為 payses_...）"
    )
  }

  const { result } = await getEcpayPaymentInfoWorkflow(req.scope).run({
    input: { sessionId },
  })

  res.json(result)
}
