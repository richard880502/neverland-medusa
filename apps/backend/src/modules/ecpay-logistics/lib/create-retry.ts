/**
 * 超商物流單建單失敗後的重試節奏。
 *
 * 同一張訂單固定用同一個 MerchantTradeNo，綠界會拒絕用過的編號，
 * 所以重試不會多建一張。
 */

export type CreateFailureKind = "network" | "rate_limited"

export const CREATE_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000

/** 停在 pending 超過這個時間，代表送到一半主機重啟了，由排程接著試 */
export const CREATE_PENDING_TIMEOUT_MS = 10 * 60 * 1000

export const CREATE_ALERT_AFTER_MS = 30 * 60 * 1000

const HOUR_MS = 60 * 60 * 1000
const RECENT_COOLDOWN_MS = 4 * 60 * 1000
const OLD_COOLDOWN_MS = 29 * 60 * 1000
const RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000

/** 排程每 5 分鐘跑一次，冷卻時間少抓 1 分鐘，才不會剛好錯過一輪 */
export function nextCreateAttemptAt(
  kind: CreateFailureKind,
  firstAttemptAt: Date,
  now: Date,
): Date | null {
  const nowMs = now.getTime()
  const delayMs =
    kind === "rate_limited"
      ? RATE_LIMIT_COOLDOWN_MS
      : nowMs - firstAttemptAt.getTime() < HOUR_MS
        ? RECENT_COOLDOWN_MS
        : OLD_COOLDOWN_MS

  const next = new Date(nowMs + delayMs)

  // 超過 24 小時就交給人看，自動重試再跑下去只是不斷撞同一面牆
  if (next.getTime() > firstAttemptAt.getTime() + CREATE_RETRY_WINDOW_MS) {
    return null
  }

  return next
}

export function shouldAlertCreateFailure(
  firstAttemptAt: Date,
  now: Date,
): boolean {
  return now.getTime() - firstAttemptAt.getTime() >= CREATE_ALERT_AFTER_MS
}

// 綠界實際回「重覆」；「重複」是常見寫法，一起認
const DUPLICATE_TRADE_NO = /編號(重覆|重複)/

/** 編號用過，代表上一次其實有建成，只是沒收到回覆 */
export function isDuplicateTradeNoMessage(
  message: string | undefined | null,
): boolean {
  if (!message) {
    return false
  }

  return DUPLICATE_TRADE_NO.test(message)
}
