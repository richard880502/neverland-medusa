/**
 * 管理員確認「這筆訂單的非信用卡付款，已經在綠界商家後台手動退款完成」。
 *
 * 驗證由框架自動處理——Medusa 對整個 `/admin` 前綴掛了
 * `authenticate("user", ["bearer","session","api-key"])`（見
 * @medusajs/framework/dist/http/router.js），這裡不需要、也不該自己加。
 *
 * 見 confirm-ecpay-manual-refund.ts 的完整說明：這不會執行任何退款，只是
 * 讓 refundPayment() 之後放行——管理員按下這個之前，錢必須已經真的在綠界
 * 後台退給客人了。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { confirmEcpayManualRefundWorkflow } from "../../../../../workflows/confirm-ecpay-manual-refund"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const { result } = await confirmEcpayManualRefundWorkflow(req.scope).run({
    input: { orderId: req.params.id },
  })

  res.json({ confirmed_count: result.confirmed_count })
}
