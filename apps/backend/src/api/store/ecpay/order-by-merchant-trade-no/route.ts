/**
 * 讓客人的瀏覽器從綠界 OrderResultURL 落地時查回自己的訂單。
 *
 *   GET /store/ecpay/order-by-merchant-trade-no?merchant_trade_no=NL...
 *
 * ## 為什麼需要這個端點
 *
 * 綠界的 OrderResultURL 機制是：客人付款完成後，**綠界的伺服器對這個網址發出
 * 一個 HTTP POST**（帶 MerchantTradeNo、RtnCode、TradeAmt 等），把客人的
 * 瀏覽器導到這裡。這跟 ReturnURL（另一條「伺服器對伺服器」回呼，見
 * api/ecpay/callback/route.ts，是付款結果與建立訂單的唯一權威來源）是兩條
 * 獨立路徑 -- 客人瀏覽器落地時手上只有 MerchantTradeNo，沒有 Medusa 的
 * order id 或 payment session id，沒辦法直接查訂單。
 *
 * ## 未登入可存取
 *
 * 客人這時通常還沒登入（也可能從沒註冊過帳號）。授權模型比照
 * get-payment-info.ts：merchant_trade_no 本身當作「持有即授權」的能力憑證，
 * 詳細理由見 workflows/ecpay/get-order-by-merchant-trade-no.ts 的說明。
 *
 * ## 查不到不是錯誤
 *
 * ReturnURL 可能還沒處理完就被客人瀏覽器搶先落地（真實的競態條件，不是
 * 異常），這裡一律回 200 加 `status: "pending"`，讓前台顯示「請稍後刷新」，
 * 不當成例外丟 500。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { getEcpayOrderByMerchantTradeNoWorkflow } from "../../../../workflows/ecpay/get-order-by-merchant-trade-no"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const merchantTradeNo = req.query.merchant_trade_no

  if (typeof merchantTradeNo !== "string" || !merchantTradeNo) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "缺少必要的 merchant_trade_no 查詢參數"
    )
  }

  const { result } = await getEcpayOrderByMerchantTradeNoWorkflow(
    req.scope
  ).run({
    input: { merchantTradeNo },
  })

  res.json(result)
}
