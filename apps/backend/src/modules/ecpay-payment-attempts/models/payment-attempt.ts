import { model } from "@medusajs/framework/utils"

/**
 * 一筆「送給綠界的 MerchantTradeNo」的追蹤紀錄。
 *
 * 訂單只在綠界的伺服器端回呼到達時才建立，回呼遺失（連不上我們的主機）時
 * 客人已付款卻沒有訂單。Medusa 在客人重選付款方式時會刪掉舊的付款
 * session，所以編號要存在自己的表格，之後用 QueryTradeInfo 補查。
 */
const EcpayPaymentAttempt = model.define("ecpay_payment_attempt", {
  id: model.id({ prefix: "payatt" }).primaryKey(),
  merchant_trade_no: model.text().unique(),
  session_id: model.text(),
  payment_collection_id: model.text(),
  amount: model.number(),
  payment_method: model.text(),
  /** open 等結果；settled 訂單已成立且已付款；closed 未付款、不再追；
   *  attention 已付款但建單失敗，已通知店務 */
  status: model
    .enum(["open", "settled", "closed", "attention"])
    .default("open"),
  checks: model.number().default(0),
  failures: model.number().default(0),
  last_error: model.text().nullable(),
  last_checked_at: model.dateTime().nullable(),
  /** null 代表不會再查了 */
  next_check_at: model.dateTime().nullable(),
})

export default EcpayPaymentAttempt
