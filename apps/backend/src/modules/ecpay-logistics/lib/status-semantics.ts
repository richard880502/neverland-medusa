/**
 * 把綠界物流狀態代碼（RtnCode）解讀成三種語意狀態之一，供訂單狀態查詢頁
 * （[medusa_order_status]）顯示、以及觸發一次性的「已出貨」通知信。
 *
 * ## 已知風險（使用者已知情並明確要求建置，2026-09-11）
 *
 * `../lib/status.ts` 檔頭記錄過：綠界官方沒有直接公開物流狀態代碼表，
 * 而 ECPay 官方 AI Skill（https://github.com/ECPay/ECPay-API-Skill）內
 * 兩份文件對同一個代碼的說明**互相矛盾**——直接向這個 repo 查證確認過：
 *
 *   - `guides/06-logistics-domestic.md`（快速上手範例）第 239 行：
 *     `'2067': '消費者已取貨（7-ELEVEN）'`
 *   - `guides/20-error-codes-reference.md`（正式狀態碼參考表）第 251 行：
 *     `2067 | 逾期未取退回 | 7-ELEVEN`
 *
 * 意思完全相反（一個是「拿到貨了」，一個是「沒拿、被退回」）。這裡選用
 * guides/20 那份看起來較完整、內部一致的正式參考表，**不採用**
 * guides/06 快速上手指南裡那個已知有誤的簡化範例——但即使只採用
 * guides/20，也不能保證這份表完全正確，只是相對可信。使用者在看過這個
 * 矛盾的實際證據之後，仍然明確要求建置這個功能，接受這個殘餘風險。
 *
 * ## 對照表來源
 *
 * guides/20-error-codes-reference.md 的「常用物流狀態碼速查」：
 *
 *   | 狀態碼 | 含義       | 適用商店         |
 *   |--------|-----------|-----------------|
 *   | 2030   | 已出貨/已到店 | 7-ELEVEN      |
 *   | 2063   | 已取件     | 7-ELEVEN        |
 *   | 2067   | 逾期未取退回 | 7-ELEVEN       |
 *   | 3022   | 已到店     | 全家            |
 *   | 3024   | 已取件     | 全家            |
 *   | 3032   | 逾期退回   | 全家            |
 *   | 3122   | 已到店     | 萊爾富          |
 *   | 3124   | 已取件     | 萊爾富          |
 *
 * 這個專案目前只用 UNIMARTC2C（7-ELEVEN）、FAMIC2C（全家）兩種子類型
 * （見 modules/ecpay-logistics/lib/constants.ts 的 C2C_SUB_TYPES），
 * 萊爾富/OK 的代碼一併列入是為了不要漏接，實際上目前不會用到。
 *
 * 「已到店」等同於這個功能語意上的「已出貨」——超商取貨本來就是「貨到店、
 * 客人自己去領」，貨從倉庫出來、送達門市的那一刻，對客人來說就是「東西
 * 寄出去了」，跟宅配的「已出貨」是同一個概念，只是最後一哩由客人自己
 * 完成而不是宅配員送到家。宅配（郵局宅配，走 Medusa 原生 fulfillment）
 * 已經有自己的出貨信，見 workflows/send-order-shipped-email.ts，跟這裡
 * 完全獨立。
 */

export type LogisticsSemanticStage = "arrived" | "picked_up" | "delivery_failed"

const ARRIVED_CODES = new Set(["2030", "3022", "3122"])
const PICKED_UP_CODES = new Set(["2063", "3024", "3124"])
const DELIVERY_FAILED_CODES = new Set(["2067", "3032"])

export function resolveLogisticsSemanticStage(
  rtnCode: string
): LogisticsSemanticStage | null {
  if (ARRIVED_CODES.has(rtnCode)) {
    return "arrived"
  }
  if (PICKED_UP_CODES.has(rtnCode)) {
    return "picked_up"
  }
  if (DELIVERY_FAILED_CODES.has(rtnCode)) {
    return "delivery_failed"
  }
  return null
}

/**
 * 語意狀態的先後順序，用來判斷新收到的狀態是不是「進步」，避免狀態碼
 * 亂序抵達時讓查詢頁顯示的狀態往回跳（例如已經是「已取件」，又收到一筆
 * 較舊、判讀成「已到店」的通知，不該覆蓋成「已到店」）。
 *
 * `delivery_failed` 不放進這個序列裡——那是一個獨立的終止狀態，不管
 * 目前處在哪個階段，一旦收到都直接覆蓋（退貨這件事本身比「進度往前」
 * 更重要，客人跟管理員都需要立刻看到）。
 */
const STAGE_ORDER: Record<Exclude<LogisticsSemanticStage, "delivery_failed">, number> = {
  arrived: 1,
  picked_up: 2,
}

export function isSemanticStageAdvance(
  current: LogisticsSemanticStage | null,
  incoming: LogisticsSemanticStage
): boolean {
  if (incoming === "delivery_failed") {
    return true
  }
  if (!current || current === "delivery_failed") {
    return true
  }
  return STAGE_ORDER[incoming] >= STAGE_ORDER[current]
}

/** 中文顯示字串，給訂單狀態查詢頁跟通知信用。 */
export function describeLogisticsSemanticStage(
  stage: LogisticsSemanticStage | null
): string | null {
  switch (stage) {
    case "arrived":
      return "已到店（已出貨）"
    case "picked_up":
      return "已取件"
    case "delivery_failed":
      return "逾期未取，已退回"
    default:
      return null
  }
}
