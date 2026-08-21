/**
 * 解析綠界繳費期限字串，抽成純函式才能不用真的跑一次排程就測到時區換算
 * 對不對——這是逾期自動取消（jobs/expire-ecpay-async-orders.ts）最容易
 * 悄悄出錯的地方：算錯時區只會讓訂單「早取消」或「晚取消」，不會有任何
 * 錯誤訊息，很難從結果反推是不是這裡的問題。
 */

/**
 * 把繳費期限字串解析成真正的時間點。
 *
 * 綠界所有時間欄位都是**台灣時間（UTC+8）**，不是伺服器容器的本機時區
 * ——跟 ecpay-aio.ts 的 formatTradeDate() 假設一致。
 *
 * - ATM 是 `yyyy/MM/dd`（當天結束前都算有效，所以補到 23:59:59）
 * - CVS／BARCODE 是 `yyyy/MM/dd HH:mm:ss`
 *
 * 格式不符合時回傳 null，呼叫端應該記錄下來人工檢查，不能當成「還沒過期」
 * 悄悄跳過。
 */
export function parseExpireDate(value: string): Date | null {
  const match = value.match(
    /^(\d{4})\/(\d{2})\/(\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?$/
  )

  if (!match) {
    return null
  }

  const [, year, month, day, hour, minute, second] = match
  const hasTime = hour !== undefined

  // 用 UTC+8 表示的時間反推對應的 UTC 時間點：直接組出 UTC+8 當地時刻的
  // ISO 字串再減 8 小時，比在本機時區用 Date 建構子猜測更不會出錯。
  const localIso = `${year}-${month}-${day}T${hasTime ? `${hour}:${minute}:${second}` : "23:59:59"}+08:00`
  const parsed = new Date(localIso)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}
