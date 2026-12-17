const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * 查詢排程的全部可調數字，集中於此；要改排程只動這裡。
 *
 * steps 依「建立後經過多久（maxAge）」分段：age 落在哪一段，就用該段的
 * interval 當查詢間隔；由新到舊排列，越舊的嘗試查得越稀疏。
 */
export const CHECK_SCHEDULE = {
  /** 建立付款 session 後第一次查詢的延遲 */
  firstCheck: 3 * MINUTE,
  /** 依建立時間分段的查詢間隔 */
  steps: [
    { maxAge: 30 * MINUTE, interval: 5 * MINUTE },
    { maxAge: 2 * HOUR, interval: 10 * MINUTE },
    { maxAge: 24 * HOUR, interval: 60 * MINUTE },
  ],
  /** 非同步付款超過 24 小時後的查詢間隔 */
  asyncInterval: 6 * HOUR,
  /** 有繳費期限時，期限過後再追多久 */
  deadlineGrace: 24 * HOUR,
  /** 沒設繳費期限時，建立後最久追到多久 */
  maxAgeWithoutDeadline: 8 * DAY,
  /** 查詢／補單失敗後的重試間隔：建立後 24 小時內 */
  retry: { maxAge: 24 * HOUR, interval: 5 * MINUTE },
  /** 建立超過 24 小時後失敗的重試間隔：查詢失敗永遠不結案，只能越問越稀疏 */
  retryAfter24h: 6 * HOUR,
} as const

/** 建立付款 session 後第一次查詢的時間 */
export function firstCheckAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + CHECK_SCHEDULE.firstCheck)
}

/**
 * 下一次查詢綠界 QueryTradeInfo 的時間，null 代表不再查。
 *
 * 越舊的嘗試查得越稀疏；超過 24 小時後，信用卡（同步付款）直接放棄，
 * 非同步付款再追到繳費期限後 24 小時（沒設期限就用建立後 8 天）。
 */
export function nextCheckAt(input: {
  createdAt: Date
  now: Date
  isAsync: boolean
  expiresAt?: Date | null
}): Date | null {
  const { createdAt, now, isAsync, expiresAt } = input
  const age = now.getTime() - createdAt.getTime()

  const step = CHECK_SCHEDULE.steps.find((s) => age < s.maxAge)
  if (step) {
    return new Date(now.getTime() + step.interval)
  }

  if (!isAsync) {
    return null
  }

  const deadline = expiresAt
    ? expiresAt.getTime() + CHECK_SCHEDULE.deadlineGrace
    : createdAt.getTime() + CHECK_SCHEDULE.maxAgeWithoutDeadline

  if (now.getTime() >= deadline) {
    return null
  }

  return new Date(now.getTime() + CHECK_SCHEDULE.asyncInterval)
}

/**
 * 查詢失敗（或補單失敗）後的重試時間。
 *
 * 查詢失敗不代表沒付款，所以永遠不會把 attempt 結案；但綠界掛掉時也不能
 * 每兩分鐘猛打，所以建立超過 24 小時後把間隔拉到 6 小時。
 */
export function retryCheckAt(input: { createdAt: Date; now: Date }): Date {
  const { createdAt, now } = input
  const age = now.getTime() - createdAt.getTime()
  const interval =
    age < CHECK_SCHEDULE.retry.maxAge
      ? CHECK_SCHEDULE.retry.interval
      : CHECK_SCHEDULE.retryAfter24h

  return new Date(now.getTime() + interval)
}
