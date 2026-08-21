/**
 * 綠界 QueryTradeInfo API——主動查詢一筆交易目前的真實狀態。
 *
 * 這支 API 目前只有一個用途：逾期自動取消排程
 * （jobs/expire-ecpay-async-orders.ts）在準備取消一筆「已過繳費期限、
 * 本地紀錄還是未付款」的訂單之前，先問綠界一次「這筆真的沒付嗎」——
 * 避免 ReturnURL 回呼遺失或延遲，導致我們取消了一筆客人其實已經付款的
 * 訂單（見綠界官方文件對逾期排程的建議做法）。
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

export interface QueryTradeInfoOptions {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: "stage" | "production"
}

export type QueryTradeInfoResult =
  | {
      /** 查詢本身成功執行（HTTP 200 且回應可解析），不代表交易一定已付款 */
      ok: true
      /** "1" 代表已付款，其餘（含空字串）代表尚未付款 */
      tradeStatus: string
      raw: Record<string, string>
    }
  | {
      /** 查詢失敗（網路錯誤、逾時、回應格式不明）——呼叫端絕對不能把這個
       * 當成「已確認未付款」，只能當成「這次沒查到，之後再試」。 */
      ok: false
      reason: string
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
    result[decodeURIComponent(key)] = decodeURIComponent(rest.join("=") ?? "")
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
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
    })
  } catch (error) {
    return {
      ok: false,
      reason: `HTTP 請求失敗：${error instanceof Error ? error.message : String(error)}`,
    }
  }

  if (!response.ok) {
    return { ok: false, reason: `綠界回應非 2xx：HTTP ${response.status}` }
  }

  const text = await response.text()
  const raw = parseUrlEncodedResponse(text)

  if (!raw.TradeStatus && !raw.RtnCode) {
    // 兩個關鍵欄位都沒有，代表回應格式不是預期的樣子（可能是錯誤頁面）
    return { ok: false, reason: `回應格式無法解析：${text.slice(0, 200)}` }
  }

  return { ok: true, tradeStatus: raw.TradeStatus ?? "", raw }
}
