import { model } from "@medusajs/framework/utils"

/**
 * 物流狀態變更紀錄（**append-only**，只新增不修改不刪除）。
 *
 * 為什麼要獨立一張表而不是只更新物流單上的目前狀態：
 *   1. 綠界官方明言物流狀態代碼「會不定時更新」，且我們目前無法確定部分代碼的
 *      語意（見 lib/status.ts）。把每一次通知原封不動存下來，日後拿到正確的
 *      代碼表就能回頭重新解讀，不需要重新跟綠界要資料。
 *   2. 7-ELEVEN C2C「二次進店」會重新發送狀態通知，同一張物流單會收到重複、
 *      甚至看起來像回退的狀態。只看最新狀態會失去這個過程。
 *   3. 出貨爭議（客人說沒到貨）時，這是唯一的稽核軌跡。
 *
 * 服務層刻意只使用 create，不提供更新或刪除的包裝方法。
 */
const EcpayLogisticsStatusLog = model
  .define("ecpay_logistics_status_log", {
    id: model.id().primaryKey(),
    /** 對應 ecpay_logistics_order.merchant_trade_no */
    merchant_trade_no: model.text(),
    all_pay_logistics_id: model.text().nullable(),
    /** 綠界原始狀態代碼，字串保存（綠界以字串送出，例如 "300"） */
    rtn_code: model.text(),
    rtn_msg: model.text().nullable(),
    /** 綠界的 UpdateStatusDate 原字串，未做時區轉換 */
    update_status_date: model.text().nullable(),
    /** 這筆紀錄的來源：create（建單回應）或 notify（狀態通知） */
    source: model.text(),
    /** 完整原始 payload，含 CheckMacValue，供日後重新驗證 */
    payload: model.json().nullable(),
  })
  .indexes([
    { on: ["merchant_trade_no"] },
    { on: ["all_pay_logistics_id"] },
  ])

export default EcpayLogisticsStatusLog
