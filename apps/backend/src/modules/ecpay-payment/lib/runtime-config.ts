/**
 * 綠界設定的行程內共享快取。
 *
 * ## 為什麼需要這個東西
 *
 * Payment provider 在 Medusa 裡是**模組隔離**的：它建構時拿到的 Awilix cradle
 * 只有 payment 模組自己的註冊項，解析 `neverland_settings` 會失敗
 * （實測錯誤：`Could not resolve 'neverland_settings'`），即使該模組確實註冊在
 * app 層 container 裡也一樣。所以 provider 沒有辦法自己去查後台設定。
 *
 * 解法：由**能夠存取 app 層 container 的地方**（HTTP middleware，見
 * src/api/middlewares.ts）在請求進入時把設定讀出來塞進這裡，provider 再從這裡讀。
 * 兩者在同一個 Node 行程，所以這個模組層級的單例是共享的。
 *
 * ## 已知限制（刻意接受）
 *
 * 這是**行程內**機制。若之後水平擴展成多個 Medusa 實例，每個實例各有自己的
 * 快取，但因為每個請求進來都會由該實例的 middleware 重新從資料庫載入，
 * 所以實際上不會讀到過期的值 —— 每個實例都會自己保持最新。
 *
 * 真正的限制是：**沒有經過 HTTP 請求的路徑**（例如背景排程任務直接呼叫
 * provider）不會觸發 middleware，那時會退回建構時的環境變數設定。
 * 目前綠界的所有進入點都是 HTTP（結帳、回呼），所以不影響。
 */

export interface EcpayRuntimeConfig {
  merchant_id?: string
  hash_key?: string
  hash_iv?: string
  environment?: string
  return_url?: string
  order_result_url?: string
  client_back_url?: string
  /** ATM／條碼的取號通知網址（PaymentInfoURL）；空的話沿用 return_url */
  payment_info_url?: string
  /** 後台存的都是字串，數字欄位要自己轉型 */
  atm_expire_days?: string
  /** 單位是分鐘，不是天——跟 barcode_expire_days 不一樣，見 ecpay-aio.ts 的說明 */
  cvs_expire_minutes?: string
  barcode_expire_days?: string
  /** 以逗號分隔的付款方式白名單，例 "Credit,ATM"；空的話代表全部開放 */
  enabled_payment_methods?: string
}

let current: EcpayRuntimeConfig | null = null
let updatedAt = 0

/**
 * 由 app 層（middleware）呼叫，把資料庫裡的綠界設定推進來。
 * 傳入空物件是合法的 —— 代表資料庫沒有任何設定，provider 應退回環境變數。
 */
export function setEcpayRuntimeConfig(values: EcpayRuntimeConfig): void {
  current = values
  updatedAt = Date.now()
}

/**
 * 由 provider 呼叫。回傳 null 代表「還沒有人推過設定」，
 * 這時 provider 應該完全使用建構時的環境變數設定。
 */
export function getEcpayRuntimeConfig(): EcpayRuntimeConfig | null {
  return current
}

/** 診斷用：最後一次更新的時間（0 表示從未更新） */
export function getEcpayRuntimeConfigUpdatedAt(): number {
  return updatedAt
}
