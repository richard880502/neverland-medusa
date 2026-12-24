/**
 * 物流狀態通知的冪等與狀態推進判斷。
 *
 * 這個檔案只管「是不是重複通知」和「要不要蓋掉目前的代碼」，兩件事都只看時間，
 * 不看代碼的意思。代碼代表什麼階段在 status-table.ts／status-semantics.ts。
 */

export interface StatusNotificationLike {
  all_pay_logistics_id?: string | null
  rtn_code: string
  update_status_date?: string | null
}

export interface CurrentStatusLike {
  current_rtn_code?: string | null
  last_status_at?: string | null
}

/**
 * 這一筆通知是不是已經處理過的重複通知。
 *
 * 綠界在沒收到 1|OK 時會重送，同一筆狀態可能來好幾次。判斷依據是
 * 「同一張物流單 + 同一個狀態碼 + 同一個更新時間」三者都相同。
 *
 * 為什麼不能只比對狀態碼：7-ELEVEN C2C 二次進店會**重新發送**狀態通知，
 * 同一個代碼會在不同時間合法地出現兩次，那是兩個真實事件，不是重複。
 */
export function isDuplicateStatusNotification(
  existingLogs: StatusNotificationLike[],
  incoming: StatusNotificationLike
): boolean {
  return existingLogs.some(
    (log) =>
      log.rtn_code === incoming.rtn_code &&
      (log.update_status_date ?? "") === (incoming.update_status_date ?? "") &&
      (log.all_pay_logistics_id ?? "") === (incoming.all_pay_logistics_id ?? "")
  )
}

/**
 * 要不要把這筆通知寫成物流單上的「目前狀態」。
 *
 * 判斷只看時間，不看代碼大小 —— 二次進店本來就會讓狀態看起來「回退」，
 * 那個回退是真實的。
 *
 * 時間比較直接用字串：綠界的 UpdateStatusDate 是零補位的
 * `yyyy/MM/dd HH:mm:ss`，字典序等於時間序，不需要解析也不需要處理時區
 * （綠界送的是 UTC+8，我們原樣保存）。
 *
 * 沒有時間的通知一律視為可推進：資訊不足時，最新收到的就是最新狀態。
 */
export function shouldAdvanceCurrentStatus(
  current: CurrentStatusLike | null | undefined,
  incoming: StatusNotificationLike
): boolean {
  if (!current?.current_rtn_code) {
    return true
  }

  const currentAt = current.last_status_at ?? ""
  const incomingAt = incoming.update_status_date ?? ""

  if (!incomingAt || !currentAt) {
    return true
  }

  return incomingAt >= currentAt
}
