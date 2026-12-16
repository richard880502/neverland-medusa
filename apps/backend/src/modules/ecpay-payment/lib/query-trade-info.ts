/**
 * 綠界 QueryTradeInfo API——主動查詢一筆交易目前的真實狀態。
 *
 * 這支 API 有兩個用途：
 * 1. 逾期自動取消排程（jobs/expire-ecpay-async-orders.ts）在準備取消一筆
 *    「已過繳費期限、本地紀錄還是未付款」的訂單之前，先問綠界一次
 *    「這筆真的沒付嗎」——避免 ReturnURL 回呼遺失或延遲，導致我們取消了
 *    客人其實已經付款的訂單（見綠界官方文件對逾期排程的建議做法）。
 * 2. 付款通知遺失的補救排程（jobs/reconcile-ecpay-payments.ts）：Medusa 在
 *    客人重選付款方式時會刪掉舊的 payment session，所以送出去的
 *    MerchantTradeNo 記在自己的表格裡，靠這支 API 追問「到底付了沒有」。
 *
 * 跟 ReturnURL／PaymentInfoURL 那兩個**被動接收**綠界通知的端點不同，這裡
 * 是我們**主動發出** HTTP 請求給綠界，所以不需要驗證回應的 CheckMacValue
 * （不是公開端點、對方不是任意第三方能偽造的來源），但請求本身仍要照規格
 * 帶上 CheckMacValue，否則綠界會拒絕。
 */

import { calculateCheckMacValue } from "./checkmacvalue"

export const ECPAY_QUERY_TRADE_INFO_ENDPOINTS = {
  stage: "https://payment-stage.ecpay.com.tw/Cashier/QueryTradeInfo/V5",
  production: "https://payment.ecpay.com.tw/Cashier/QueryTradeInfo/V5",
} as const

/**
 * 只有這四個 TradeStatus 是綠界的「明確答案」（2026-12-16 在測試站實測）：
 * 1 已付款、0 已成立但未付款、10200047 查無此交易、10200095 付款失敗。
 * 其他值都可能是**我們**的請求有問題（10200084 時鐘不符、10200073 簽章錯誤），
 * 一律當「沒有答案」，否則取消逾期訂單的排程會砍掉已付款的訂單。
 */
const DEFINITE_TRADE_STATUS = new Set(["1", "0", "10200047", "10200095"])

export interface QueryTradeInfoOptions {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: "stage" | "production"
}

export type QueryTradeInfoResult =
  | {
      /** 綠界給出明確答案（TradeStatus 必為 DEFINITE_TRADE_STATUS 之一） */
      ok: true
      /** "1" 已付款；"0"、"10200047"、"10200095" 是「確定沒付款」 */
      tradeStatus: string
      raw: Record<string, string>
    }
  | {
      /** 查詢失敗（網路錯誤、逾時、回應格式不明、TradeStatus 看不懂）——
       * 呼叫端絕對不能把這個當成「已確認未付款」，只能當成「這次沒查到，
       * 之後再試」。 */
      ok: false
      reason: string
    }

/** 綠界偶爾會給出壞掉的跳脫序列：解不開就保留原文，不要讓整筆查詢炸掉 */
function decodeValue(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "))
  } catch {
    return value
  }
}

/**
 * 把 QueryTradeInfo 回應的 URL-encoded 字串解析成物件。
 *
 * 官方文件回應格式是 `key1=value1&key2=value2...`（跟一般 querystring 一致），
 * 不是 JSON——這點跟站內付 2.0 不同，不要混用解析邏輯。
 */
function parseUrlEncodedResponse(body: string): Record<string, string> {
  const result: Record<string, string> = {}

  for (const pair of body.split("&")) {
    if (!pair) continue
    const [key, ...rest] = pair.split("=")
    if (!key) continue
    result[decodeValue(key)] = decodeValue(rest.join("="))
  }

  return result
}

/**
 * 查詢一筆交易的真實狀態。
 *
 * `TimeStamp` 只有 **3 分鐘**有效——這是實測過的地雷，不是文件隨口一提，
 * 呼叫端不能快取這個函式的參數重送，每次呼叫都要重新產生。
 */
export async function queryTradeInfo(
  merchantTradeNo: string,
  options: QueryTradeInfoOptions
): Promise<QueryTradeInfoResult> {
  const params: Record<string, string> = {
    MerchantID: options.merchantId,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp: String(Math.floor(Date.now() / 1000)),
  }

  params.CheckMacValue = calculateCheckMacValue(params, options.hashKey, options.hashIv)

  const endpoint = ECPAY_QUERY_TRADE_INFO_ENDPOINTS[options.environment]

  let response: Response
  let text: string
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(15_000),
    })
    // 讀 body 也放在 try 裡：連線在中途斷掉同樣只是「這次沒查到」
    text = await response.text()
  } catch (error) {
    return {
      ok: false,
      reason: `HTTP 請求失敗：${error instanceof Error ? error.message : String(error)}`,
    }
  }

  if (!response.ok) {
    return { ok: false, reason: `綠界回應非 2xx：HTTP ${response.status}` }
  }

  const raw = parseUrlEncodedResponse(text)
  const tradeStatus = raw.TradeStatus

  // 看不懂的答案（時鐘不符、簽章錯誤、錯誤頁面）可能是我們的問題，
  // 當成「沒付款」會讓取消逾期訂單的排程砍掉已付款的訂單
  if (!tradeStatus || !DEFINITE_TRADE_STATUS.has(tradeStatus)) {
    return {
      ok: false,
      reason: `綠界沒有給出明確結果：TradeStatus=${tradeStatus ?? ""}`,
    }
  }

  return { ok: true, tradeStatus, raw }
}
