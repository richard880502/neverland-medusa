/**
 * email-retry-policy 的單元測試。
 * 用固定的 now 逐條驗證重寄視窗、重寄判斷與客服通知判斷，
 * 每個邊界都測「正好等於」與「差 1 毫秒」兩側。
 */

import {
  EMAIL_RETRY_WINDOW_MS,
  retryWindowMs,
  shouldAlertStaff,
  shouldRetryEmail,
} from "../email-retry-policy"
import type { EmailRecord } from "../email-retry-policy"

const NOW = new Date("2026-12-16T04:00:00.000Z")
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** ageMs 是建立至今的毫秒數，sinceMs 是上次嘗試至今的毫秒數 */
function makeRecord(
  ageMs: number,
  sinceMs: number,
  overrides: Partial<EmailRecord> = {}
): EmailRecord {
  return {
    template: null,
    status: "failure",
    idempotency_key: "welcome:42",
    created_at: new Date(NOW.getTime() - ageMs).toISOString(),
    updated_at: new Date(NOW.getTime() - sinceMs).toISOString(),
    ...overrides,
  }
}

describe("retryWindowMs", () => {
  it("重設密碼模板回傳 12 分鐘", () => {
    expect(retryWindowMs("reset-password")).toBe(12 * MINUTE)
  })

  it("管理員重設密碼模板回傳 12 分鐘", () => {
    expect(retryWindowMs("admin-reset-password")).toBe(12 * MINUTE)
  })

  it("驗證信模板回傳 12 分鐘", () => {
    expect(retryWindowMs("verify-email")).toBe(12 * MINUTE)
  })

  it("其他模板回傳 24 小時", () => {
    expect(retryWindowMs("order-confirmation")).toBe(EMAIL_RETRY_WINDOW_MS)
  })

  it("null、undefined、未帶參數都回傳 24 小時", () => {
    expect(retryWindowMs(null)).toBe(EMAIL_RETRY_WINDOW_MS)
    expect(retryWindowMs(undefined)).toBe(EMAIL_RETRY_WINDOW_MS)
    expect(retryWindowMs()).toBe(EMAIL_RETRY_WINDOW_MS)
  })
})

describe("shouldRetryEmail：idempotency_key 與 status", () => {
  it("idempotency_key 為 null、空字串、undefined 時永不重寄", () => {
    expect(shouldRetryEmail(makeRecord(5 * MINUTE, 5 * MINUTE, { idempotency_key: null }), NOW)).toBe(false)
    expect(shouldRetryEmail(makeRecord(5 * MINUTE, 5 * MINUTE, { idempotency_key: "" }), NOW)).toBe(false)
    expect(shouldRetryEmail(makeRecord(5 * MINUTE, 5 * MINUTE, { idempotency_key: undefined }), NOW)).toBe(false)
  })

  it("status 為 success 時不重寄", () => {
    expect(shouldRetryEmail(makeRecord(5 * MINUTE, 5 * MINUTE, { status: "success" }), NOW)).toBe(false)
  })

  it("status 為未知值時不重寄", () => {
    expect(shouldRetryEmail(makeRecord(5 * MINUTE, 5 * MINUTE, { status: "processing" }), NOW)).toBe(false)
    expect(shouldRetryEmail(makeRecord(5 * MINUTE, 5 * MINUTE, { status: "bounced" }), NOW)).toBe(false)
  })
})

describe("shouldRetryEmail：24 小時視窗邊界", () => {
  it("age 正好 24 小時時不重寄", () => {
    expect(shouldRetryEmail(makeRecord(EMAIL_RETRY_WINDOW_MS, 0), NOW)).toBe(false)
  })

  it("age 差 1 毫秒滿 24 小時時仍重寄", () => {
    expect(
      shouldRetryEmail(makeRecord(EMAIL_RETRY_WINDOW_MS - 1, 29 * MINUTE), NOW)
    ).toBe(true)
  })
})

describe("shouldRetryEmail：pending", () => {
  it("pending 距上次嘗試差 1 毫秒滿 10 分鐘時不重寄", () => {
    expect(
      shouldRetryEmail(makeRecord(20 * MINUTE, 10 * MINUTE - 1, { status: "pending" }), NOW)
    ).toBe(false)
  })

  it("pending 距上次嘗試正好 10 分鐘時重寄", () => {
    expect(
      shouldRetryEmail(makeRecord(20 * MINUTE, 10 * MINUTE, { status: "pending" }), NOW)
    ).toBe(true)
  })

  it("pending 超過 24 小時時不重寄", () => {
    expect(
      shouldRetryEmail(
        makeRecord(EMAIL_RETRY_WINDOW_MS + 1, 10 * MINUTE, { status: "pending" }),
        NOW
      )
    ).toBe(false)
  })
})

describe("shouldRetryEmail：failure 在 1 小時內", () => {
  it("age 30 分鐘、距上次嘗試差 1 毫秒滿 4 分鐘時不重寄", () => {
    expect(shouldRetryEmail(makeRecord(30 * MINUTE, 4 * MINUTE - 1), NOW)).toBe(false)
  })

  it("age 30 分鐘、距上次嘗試正好 4 分鐘時重寄", () => {
    expect(shouldRetryEmail(makeRecord(30 * MINUTE, 4 * MINUTE), NOW)).toBe(true)
  })
})

describe("shouldRetryEmail：failure 超過或正好 1 小時改用 29 分鐘規則", () => {
  it("age 正好 1 小時、距上次嘗試 5 分鐘時不重寄（29 分鐘規則生效）", () => {
    expect(shouldRetryEmail(makeRecord(HOUR, 5 * MINUTE), NOW)).toBe(false)
  })

  it("age 正好 1 小時、距上次嘗試 28 分鐘時不重寄", () => {
    expect(shouldRetryEmail(makeRecord(HOUR, 28 * MINUTE), NOW)).toBe(false)
  })

  it("age 正好 1 小時、距上次嘗試正好 29 分鐘時重寄", () => {
    expect(shouldRetryEmail(makeRecord(HOUR, 29 * MINUTE), NOW)).toBe(true)
  })

  it("age 2 小時、距上次嘗試差 1 毫秒滿 29 分鐘時不重寄", () => {
    expect(shouldRetryEmail(makeRecord(2 * HOUR, 29 * MINUTE - 1), NOW)).toBe(false)
  })

  it("age 2 小時、距上次嘗試正好 29 分鐘時重寄", () => {
    expect(shouldRetryEmail(makeRecord(2 * HOUR, 29 * MINUTE), NOW)).toBe(true)
  })
})

describe("shouldRetryEmail：重設密碼模板的 12 分鐘視窗", () => {
  it("age 正好 12 分鐘時不重寄", () => {
    expect(
      shouldRetryEmail(
        makeRecord(12 * MINUTE, 4 * MINUTE, { template: "reset-password" }),
        NOW
      )
    ).toBe(false)
  })

  it("age 差 1 毫秒滿 12 分鐘、距上次嘗試 4 分鐘時重寄", () => {
    expect(
      shouldRetryEmail(
        makeRecord(12 * MINUTE - 1, 4 * MINUTE, {
          template: "admin-reset-password",
        }),
        NOW
      )
    ).toBe(true)
  })

  it("重設密碼模板 age 13 分鐘時不重寄", () => {
    expect(
      shouldRetryEmail(
        makeRecord(13 * MINUTE, 4 * MINUTE, { template: "reset-password" }),
        NOW
      )
    ).toBe(false)
  })
})

describe("shouldRetryEmail：時間格式", () => {
  it("created_at／updated_at 是 Date 物件也算得出來", () => {
    const record: EmailRecord = {
      template: "order-confirmation",
      status: "failure",
      idempotency_key: "welcome:42",
      created_at: new Date(NOW.getTime() - 30 * MINUTE),
      updated_at: new Date(NOW.getTime() - 5 * MINUTE),
    }
    expect(shouldRetryEmail(record, NOW)).toBe(true)
  })
})

describe("shouldAlertStaff", () => {
  it("idempotency_key 為空時不通知", () => {
    expect(shouldAlertStaff(makeRecord(45 * MINUTE, 30 * MINUTE, { idempotency_key: null }), NOW)).toBe(false)
    expect(shouldAlertStaff(makeRecord(45 * MINUTE, 30 * MINUTE, { idempotency_key: "" }), NOW)).toBe(false)
  })

  it("status 為 success 或未知值時不通知", () => {
    expect(shouldAlertStaff(makeRecord(45 * MINUTE, 30 * MINUTE, { status: "success" }), NOW)).toBe(false)
    expect(shouldAlertStaff(makeRecord(45 * MINUTE, 30 * MINUTE, { status: "processing" }), NOW)).toBe(false)
  })

  it("重設密碼模板（12 分鐘視窗）不通知", () => {
    expect(
      shouldAlertStaff(makeRecord(45 * MINUTE, 30 * MINUTE, { template: "reset-password" }), NOW)
    ).toBe(false)
    expect(
      shouldAlertStaff(makeRecord(45 * MINUTE, 30 * MINUTE, { template: "admin-reset-password" }), NOW)
    ).toBe(false)
  })

  it("age 差 1 毫秒滿 30 分鐘時不通知", () => {
    expect(shouldAlertStaff(makeRecord(30 * MINUTE - 1, 5 * MINUTE), NOW)).toBe(false)
  })

  it("age 正好 30 分鐘時通知", () => {
    expect(shouldAlertStaff(makeRecord(30 * MINUTE, 5 * MINUTE), NOW)).toBe(true)
  })

  it("status 為 pending 且 age 正好 30 分鐘時也通知", () => {
    expect(
      shouldAlertStaff(makeRecord(30 * MINUTE, 10 * MINUTE, { status: "pending" }), NOW)
    ).toBe(true)
  })

  it("age 超過 24 小時也不設上限，仍然通知", () => {
    expect(shouldAlertStaff(makeRecord(72 * HOUR, 40 * MINUTE), NOW)).toBe(true)
  })
})
