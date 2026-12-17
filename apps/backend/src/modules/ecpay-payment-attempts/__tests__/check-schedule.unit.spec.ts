import {
  firstCheckAt,
  nextCheckAt,
  retryCheckAt,
} from "../lib/check-schedule"

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const CREATED = new Date("2026-12-16T00:00:00.000Z")

const at = (offsetMs: number): Date => new Date(CREATED.getTime() + offsetMs)

const check = (
  ageMs: number,
  isAsync: boolean,
  expiresAt?: Date | null
): Date | null =>
  nextCheckAt({
    createdAt: CREATED,
    now: at(ageMs),
    isAsync,
    expiresAt,
  })

describe("firstCheckAt", () => {
  it("建立後 3 分鐘", () => {
    expect(firstCheckAt(CREATED).getTime()).toBe(CREATED.getTime() + 3 * MINUTE)
  })

  it("不更動傳入的日期", () => {
    const createdAt = new Date(CREATED)
    firstCheckAt(createdAt)
    expect(createdAt.getTime()).toBe(CREATED.getTime())
  })
})

describe("nextCheckAt：30 分鐘內", () => {
  it("剛建立：5 分鐘後", () => {
    expect(check(0, false)!.getTime()).toBe(CREATED.getTime() + 5 * MINUTE)
  })

  it("29 分 59 秒：5 分鐘後", () => {
    expect(
      check(29 * MINUTE + 59_000, false)!.getTime()
    ).toBe(CREATED.getTime() + 34 * MINUTE + 59_000)
  })

  it("以 now 起算，不是建立時間", () => {
    const now = at(10 * MINUTE)
    const result = nextCheckAt({ createdAt: CREATED, now, isAsync: false })
    expect(result!.getTime()).toBe(now.getTime() + 5 * MINUTE)
  })
})

describe("nextCheckAt：30 分鐘到 2 小時", () => {
  it("剛好 30 分鐘：10 分鐘後", () => {
    expect(check(30 * MINUTE, false)!.getTime()).toBe(
      CREATED.getTime() + 40 * MINUTE
    )
  })

  it("1 小時：10 分鐘後", () => {
    expect(check(60 * MINUTE, false)!.getTime()).toBe(
      CREATED.getTime() + 70 * MINUTE
    )
  })

  it("1 小時 59 分 59 秒：10 分鐘後", () => {
    expect(
      check(2 * HOUR - 1_000, false)!.getTime()
    ).toBe(CREATED.getTime() + 2 * HOUR + 10 * MINUTE - 1_000)
  })
})

describe("nextCheckAt：2 小時到 24 小時", () => {
  it("剛好 2 小時：60 分鐘後", () => {
    expect(check(2 * HOUR, false)!.getTime()).toBe(
      CREATED.getTime() + 3 * HOUR
    )
  })

  it("12 小時：60 分鐘後", () => {
    expect(check(12 * HOUR, false)!.getTime()).toBe(
      CREATED.getTime() + 13 * HOUR
    )
  })

  it("23 小時 59 分 59 秒：60 分鐘後", () => {
    expect(
      check(24 * HOUR - 1_000, false)!.getTime()
    ).toBe(CREATED.getTime() + 25 * HOUR - 1_000)
  })
})

describe("nextCheckAt：超過 24 小時的卡片付款", () => {
  it("剛好 24 小時：不再查", () => {
    expect(check(24 * HOUR, false)).toBeNull()
  })

  it("3 天：不再查", () => {
    expect(check(3 * DAY, false)).toBeNull()
  })

  it("即使有繳費期限也不查", () => {
    expect(check(3 * DAY, false, at(3 * DAY))).toBeNull()
  })
})

describe("nextCheckAt：超過 24 小時的非同步付款", () => {
  it("剛好 24 小時：再查一次，6 小時後", () => {
    expect(check(24 * HOUR, true)!.getTime()).toBe(
      CREATED.getTime() + 30 * HOUR
    )
  })

  it("7 天：再查一次，6 小時後", () => {
    expect(check(7 * DAY, true)!.getTime()).toBe(
      CREATED.getTime() + 7 * DAY + 6 * HOUR
    )
  })

  it("沒有期限時上限是建立後 8 天：7 天 23 小時 59 分 59 秒仍會查", () => {
    const now = at(8 * DAY - 1_000)
    const result = nextCheckAt({ createdAt: CREATED, now, isAsync: true })
    expect(result!.getTime()).toBe(now.getTime() + 6 * HOUR)
  })

  it("剛好 8 天：不再查", () => {
    expect(check(8 * DAY, true)).toBeNull()
  })

  it("9 天：不再查", () => {
    expect(check(9 * DAY, true)).toBeNull()
  })

  it("expiresAt 為 null 時與未提供相同", () => {
    expect(check(3 * DAY, true, null)).toEqual(check(3 * DAY, true, undefined))
  })
})

describe("nextCheckAt：有繳費期限的非同步付款", () => {
  const expiresAt = at(4 * DAY)

  it("期限前：6 小時後", () => {
    expect(check(3 * DAY, true, expiresAt)!.getTime()).toBe(
      CREATED.getTime() + 3 * DAY + 6 * HOUR
    )
  })

  it("期限後 23 小時 59 分 59 秒：仍會查", () => {
    const now = at(4 * DAY + 24 * HOUR - 1_000)
    const result = nextCheckAt({
      createdAt: CREATED,
      now,
      isAsync: true,
      expiresAt,
    })
    expect(result!.getTime()).toBe(now.getTime() + 6 * HOUR)
  })

  it("期限後剛好 24 小時：不再查", () => {
    expect(check(4 * DAY + 24 * HOUR, true, expiresAt)).toBeNull()
  })

  it("期限後 3 天：不再查", () => {
    expect(check(7 * DAY, true, expiresAt)).toBeNull()
  })

  it("期限早已過去：不再查", () => {
    const now = at(8 * DAY + HOUR)
    expect(
      nextCheckAt({
        createdAt: CREATED,
        now,
        isAsync: true,
        expiresAt: at(-DAY),
      })
    ).toBeNull()
  })
})

describe("retryCheckAt：24 小時內", () => {
  it("剛建立：5 分鐘後", () => {
    expect(retryCheckAt({ createdAt: CREATED, now: at(0) }).getTime()).toBe(
      CREATED.getTime() + 5 * MINUTE
    )
  })

  it("23 小時 59 分 59 秒：5 分鐘後", () => {
    const now = at(24 * HOUR - 1_000)
    expect(retryCheckAt({ createdAt: CREATED, now }).getTime()).toBe(
      now.getTime() + 5 * MINUTE
    )
  })

  it("以 now 起算，不是建立時間", () => {
    const now = at(10 * MINUTE)
    expect(retryCheckAt({ createdAt: CREATED, now }).getTime()).toBe(
      now.getTime() + 5 * MINUTE
    )
  })
})

describe("retryCheckAt：超過 24 小時", () => {
  it("剛好 24 小時：6 小時後", () => {
    expect(retryCheckAt({ createdAt: CREATED, now: at(24 * HOUR) }).getTime()).toBe(
      CREATED.getTime() + 30 * HOUR
    )
  })

  it("3 天後：6 小時後", () => {
    expect(retryCheckAt({ createdAt: CREATED, now: at(3 * DAY) }).getTime()).toBe(
      CREATED.getTime() + 3 * DAY + 6 * HOUR
    )
  })

  it("不更動傳入的日期", () => {
    const now = new Date(CREATED)
    retryCheckAt({ createdAt: CREATED, now })
    expect(now.getTime()).toBe(CREATED.getTime())
  })
})
