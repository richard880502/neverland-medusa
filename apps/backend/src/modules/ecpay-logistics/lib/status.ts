/**
 * 物流狀態通知的冪等與狀態推進判斷。
 *
 * ## 為什麼這裡沒有狀態碼對照表
 *
 * 綠界官方頁面（7440.md）不直接列出物流狀態代碼，只叫廠商到後台查，並註明
 * 「各物流商貨態代碼會不定時更新」。而官方 AI Skill 內兩份文件對同一組代碼的
 * 說明**互相矛盾**，最嚴重的是：
 *
 *   - 2067：一份說「逾期未取退回」，另一份說「消費者已取貨（7-ELEVEN）」
 *   - 3022：一份說「已到店（全家）」，另一份說「消費者成功取件」
 *
 * 這兩組的語意完全相反。猜錯的後果是「客人沒取貨卻被標記為已完成」或反之，
 * 都會直接造成金錢損失。**所以這個模組刻意不做任何語意判斷**：收到什麼代碼
 * 就原樣存進 log 與物流單，不轉成內部狀態、不觸發任何後續動作。
 *
 * TODO(待綠界確認)：向綠界取得正式的物流貨態代碼表（廠商後台 -> 物流管理 ->
 * 物流貨態代碼查詢），或在正式環境跑一筆真實訂單記錄實際的 RtnCode 序列。
 * 確認後再新增「代碼 -> 內部狀態」的映射，且映射必須放在設定或資料表，
 * 不可寫死在邏輯裡（官方明言代碼會不定時更新）。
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
 * 判斷只看時間，不看代碼大小 —— 因為我們不知道代碼的語意（見檔案開頭），
 * 也因為二次進店本來就會讓狀態看起來「回退」，那個回退是真實的。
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
