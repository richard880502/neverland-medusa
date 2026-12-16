/**
 * 客戶信箱寄送失敗後的重寄與客服通知判斷。
 *
 * 重寄視窗依模板不同：重設密碼信與驗證信的連結本身只有 15 分鐘有效，所
 * 以重寄視窗縮成 12 分鐘，避免再寄出一張已經過期的連結；其他模板一律
 * 24 小時。沒有 idempotency_key 的紀錄（此功能上線前的舊郵件、以及庫存
 * 通知）不在重寄範圍內，任何情況都不再自動重寄。
 */

export type EmailRecord = {
  template?: string | null
  status: string
  idempotency_key?: string | null
  created_at: string | Date
  updated_at: string | Date
}

export const EMAIL_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000

/** 重設密碼信與驗證信的連結 15 分鐘過期，重寄視窗抓 12 分鐘留緩衝 */
const SHORT_LIVED_TEMPLATES: ReadonlySet<string> = new Set([
  "reset-password",
  "admin-reset-password",
  "verify-email",
])
const SHORT_LIVED_WINDOW_MS = 12 * 60 * 1000

const PENDING_COOLDOWN_MS = 10 * 60 * 1000
const RECENT_FAILURE_COOLDOWN_MS = 4 * 60 * 1000
const OLD_FAILURE_COOLDOWN_MS = 29 * 60 * 1000
const STAFF_ALERT_AGE_MS = 30 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export function retryWindowMs(template?: string | null): number {
  if (template && SHORT_LIVED_TEMPLATES.has(template)) {
    return SHORT_LIVED_WINDOW_MS
  }
  return EMAIL_RETRY_WINDOW_MS
}

function toTime(value: string | Date): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime()
}

export function shouldRetryEmail(record: EmailRecord, now: Date): boolean {
  if (!record.idempotency_key) {
    return false
  }
  if (record.status !== "pending" && record.status !== "failure") {
    return false
  }

  const nowMs = now.getTime()
  const age = nowMs - toTime(record.created_at)
  if (age >= retryWindowMs(record.template)) {
    return false
  }

  const sinceAttempt = nowMs - toTime(record.updated_at)

  if (record.status === "pending") {
    return sinceAttempt >= PENDING_COOLDOWN_MS
  }

  // 1 小時內的失敗 4 分鐘後就重試；超過 1 小時的舊失敗拉長到 29 分鐘，
  // 避免對同一封信高頻重試（排程每 5 分鐘跑一次，留 1 分鐘緩衝）。
  if (age < HOUR_MS) {
    return sinceAttempt >= RECENT_FAILURE_COOLDOWN_MS
  }
  return sinceAttempt >= OLD_FAILURE_COOLDOWN_MS
}

export function shouldAlertStaff(record: EmailRecord, now: Date): boolean {
  if (!record.idempotency_key) {
    return false
  }
  if (record.status !== "failure" && record.status !== "pending") {
    return false
  }
  if (retryWindowMs(record.template) !== EMAIL_RETRY_WINDOW_MS) {
    return false
  }

  const age = now.getTime() - toTime(record.created_at)
  return age >= STAFF_ALERT_AGE_MS
}
