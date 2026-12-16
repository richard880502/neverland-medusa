import {
  CREATE_ALERT_AFTER_MS,
  CREATE_RETRY_WINDOW_MS,
  isDuplicateTradeNoMessage,
  nextCreateAttemptAt,
  shouldAlertCreateFailure,
} from "../lib/create-retry"

const first = new Date("2026-12-16T00:00:00Z")
const MINUTE_MS = 60 * 1000

function after(ms: number): Date {
  return new Date(first.getTime() + ms)
}

describe("nextCreateAttemptAt", () => {
  it("schedules 4 minutes after a network failure inside the first hour", () => {
    const now = after(59 * MINUTE_MS)

    expect(nextCreateAttemptAt("network", first, now)).toEqual(
      after(59 * MINUTE_MS + 4 * MINUTE_MS),
    )
  })

  it("stretches the cooldown to 29 minutes once the failure is 60 minutes old", () => {
    const now = after(60 * MINUTE_MS)

    expect(nextCreateAttemptAt("network", first, now)).toEqual(
      after(60 * MINUTE_MS + 29 * MINUTE_MS),
    )
  })

  it("waits 30 minutes after a rate limited response", () => {
    const now = after(12 * MINUTE_MS)

    expect(nextCreateAttemptAt("rate_limited", first, now)).toEqual(
      after(42 * MINUTE_MS),
    )
  })

  it("keeps an attempt that lands exactly on the 24 hour limit", () => {
    const now = after(CREATE_RETRY_WINDOW_MS - 29 * MINUTE_MS)

    expect(nextCreateAttemptAt("network", first, now)).toEqual(
      after(CREATE_RETRY_WINDOW_MS),
    )
  })

  it("gives up 1 ms past the 24 hour limit", () => {
    const now = after(CREATE_RETRY_WINDOW_MS - 29 * MINUTE_MS + 1)

    expect(nextCreateAttemptAt("network", first, now)).toBeNull()
  })

  it("gives up a rate limited retry 1 ms past the 24 hour limit", () => {
    const now = after(CREATE_RETRY_WINDOW_MS - 30 * MINUTE_MS + 1)

    expect(nextCreateAttemptAt("rate_limited", first, now)).toBeNull()
  })
})

describe("shouldAlertCreateFailure", () => {
  it("stays quiet 1 ms before the 30 minute mark", () => {
    expect(
      shouldAlertCreateFailure(first, after(CREATE_ALERT_AFTER_MS - 1)),
    ).toBe(false)
  })

  it("alerts exactly at the 30 minute mark", () => {
    expect(shouldAlertCreateFailure(first, after(CREATE_ALERT_AFTER_MS))).toBe(
      true,
    )
  })

  it("keeps alerting after the 30 minute mark", () => {
    expect(
      shouldAlertCreateFailure(first, after(CREATE_ALERT_AFTER_MS + MINUTE_MS)),
    ).toBe(true)
  })
})

describe("isDuplicateTradeNoMessage", () => {
  it("matches the 重覆 wording ECPay returns today", () => {
    expect(isDuplicateTradeNoMessage("廠商訂單編號重覆，請重新設定")).toBe(true)
  })

  it("matches the 重複 wording too", () => {
    expect(isDuplicateTradeNoMessage("廠商訂單編號重複，請重新設定")).toBe(true)
  })

  it("ignores other ECPay errors", () => {
    expect(isDuplicateTradeNoMessage("門市不存在，請重新選擇取貨門市")).toBe(
      false,
    )
  })

  it("ignores undefined", () => {
    expect(isDuplicateTradeNoMessage(undefined)).toBe(false)
  })

  it("ignores null", () => {
    expect(isDuplicateTradeNoMessage(null)).toBe(false)
  })

  it("ignores an empty message", () => {
    expect(isDuplicateTradeNoMessage("")).toBe(false)
  })
})
