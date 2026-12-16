import { model } from "@medusajs/framework/utils"

/**
 * 一張訂單「向綠界建立物流單」的進度，一張訂單一筆。
 *
 * merchant_trade_no 在送出之前就先存下來，之後每次重送都用同一個編號：綠界會
 * 拒絕用過的編號（2026-12-16 測試站實測，同時送三次也只建一張），所以斷線、
 * 沒收到回覆、伺服器中途重啟都可以放心重送，不會多出一張物流單。
 *
 * 建成的物流單本身存在 ecpay_logistics_order，這裡只管還沒建成的過程。
 */
const EcpayLogisticsAttempt = model.define("ecpay_logistics_attempt", {
  id: model.id({ prefix: "logiatt" }).primaryKey(),
  order_id: model.text().unique(),
  merchant_trade_no: model.text().unique(),
  /** failed 會自動重試；rejected 是綠界拒絕或訂單資料不能用，要人處理 */
  status: model
    .enum(["pending", "failed", "rejected", "created"])
    .default("pending"),
  attempts: model.number().default(0),
  last_error: model.text().nullable(),
  /** 這一輪自動重試從什麼時候算起，管理員手動重試會重新起算 */
  retry_started_at: model.dateTime(),
  last_attempt_at: model.dateTime().nullable(),
  /** null 代表不會再自動重試 */
  next_attempt_at: model.dateTime().nullable(),
})

export default EcpayLogisticsAttempt
