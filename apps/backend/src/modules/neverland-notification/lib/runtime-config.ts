/**
 * 通知信設定的行程內共享快取。
 *
 * ## 為什麼需要這個東西
 *
 * Notification provider 跟 payment provider 一樣是**模組隔離**的：它建構時
 * 拿到的 Awilix cradle 只有 notification 模組自己的註冊項，解析
 * `neverland_settings` 會失敗（跟 ecpay-payment/lib/runtime-config.ts 記錄的
 * 情況完全一樣）。provider 沒有辦法自己去查後台設定。
 *
 * 解法跟綠界金流一致：由**能夠存取 app 層 container 的地方**把設定讀出來塞進
 * 這裡，provider 再從這裡讀。差別只在誰負責推送——綠界金流是 HTTP middleware
 * （因為每次結帳都是一個 HTTP 請求），通知信沒有這種固定的 HTTP 進入點
 * （事件可能來自 ECPay 回呼、也可能是其他觸發訂單成立的路徑），所以改成由
 * `workflows/steps/send-notification.ts` 這個 step 在呼叫
 * `createNotifications()` 之前先推送——這個 step 本身跑在 app scope，可以直接
 * 解析 `neverland_settings`（跟 ecpay-logistics 的 workflow step 一樣，見該模組
 * lib/config.ts 的說明），而且跟後面呼叫 provider 是同一個 Node 行程、同一次
 * 同步呼叫鏈，不會有競態問題。
 *
 * ## 已知限制（刻意接受）
 *
 * 行程內機制，多實例水平擴展時每個實例各自快取——但因為每次送信前都會重新
 * 從資料庫載入，不會讀到過期值。真正的限制是：如果之後有「不經過
 * send-notification 這個 step」的路徑直接呼叫 provider，會退回建構時的環境
 * 變數設定（跟綠界金流一致的取捨）。
 */

export interface NotificationRuntimeConfig {
  provider?: string
  from_name?: string
  from_email?: string
  reply_to?: string
  resend_api_key?: string
  smtp_host?: string
  smtp_port?: string
  smtp_secure?: string
  smtp_user?: string
  smtp_password?: string
}

let current: NotificationRuntimeConfig | null = null
let updatedAt = 0

/**
 * 由 send-notification step 呼叫，把資料庫裡的通知信設定推進來。
 * 傳入空物件是合法的——代表資料庫沒有任何設定，provider 應退回環境變數。
 */
export function setNotificationRuntimeConfig(
  values: NotificationRuntimeConfig
): void {
  current = values
  updatedAt = Date.now()
}

/**
 * 由 provider 呼叫。回傳 null 代表「還沒有人推過設定」，
 * 這時 provider 應該完全使用建構時的環境變數設定。
 */
export function getNotificationRuntimeConfig(): NotificationRuntimeConfig | null {
  return current
}

/** 診斷用：最後一次更新的時間（0 表示從未更新） */
export function getNotificationRuntimeConfigUpdatedAt(): number {
  return updatedAt
}
