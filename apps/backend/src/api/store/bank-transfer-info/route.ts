/**
 * 銀行轉帳的收款人資訊（戶名／銀行／帳號／匯款說明），給結帳頁與訂單完成頁顯示。
 *
 *   GET /store/bank-transfer-info
 *
 * 只回傳對客人公開的收款資料，不含訂單、客人或任何金鑰。這些資料本來就會
 * 寫在每一封訂單確認信裡，所以不另外做訂單驗證；Store API 本身仍需要
 * publishable key。帳號存在 neverland-settings 的 `bank_transfer` 群組，
 * 不放在 git。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { getBankTransferInfo } from "../../../modules/bank-transfer-payment/lib/get-bank-transfer-info"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const info = await getBankTransferInfo(req.scope)
  res.json({ bank_transfer: info })
}
