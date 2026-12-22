import {
  DELIVERY_STATUSES,
  isNewerReport,
  isUndeliverable,
  parseResendEvent,
} from "../lib/resend-event"

const createdAt = "2026-12-22T03:00:00.000Z"

describe("解析 Resend 事件", () => {
  it.each(DELIVERY_STATUSES)("將 email.%s 轉成送達結果", (status) => {
    const report = parseResendEvent({
      type: "email." + status,
      created_at: createdAt,
      data: {
        email_id: "re_1",
        to: "guest@example.com",
        recipient: "guest@example.com",
        subject: "客人主旨",
      },
    })

    expect(report).toStrictEqual({
      email_id: "re_1",
      status,
      reported_at: createdAt,
    })
    expect(Object.keys(report ?? {})).toStrictEqual([
      "email_id",
      "status",
      "reported_at",
    ])
    expect(report).not.toHaveProperty("to")
    expect(report).not.toHaveProperty("recipient")
    expect(report).not.toHaveProperty("subject")
  })

  it.each([
    "email.opened",
    "email.sent",
    "email.delivery_delayed",
    "contact.created",
  ])("忽略其他事件 %s", (type) => {
    expect(
      parseResendEvent({
        type,
        created_at: createdAt,
        data: { email_id: "re_1" },
      })
    ).toBeNull()
  })

  it.each([
    { label: "null 值", body: null },
    { label: "undefined 值", body: undefined },
    { label: "字串", body: "x" },
    { label: "數字", body: 1 },
    { label: "陣列", body: [] },
    { label: "空物件", body: {} },
    {
      label: "缺少 data",
      body: {
        type: "email.delivered",
        created_at: createdAt,
      },
    },
    {
      label: "空的 email_id",
      body: {
        type: "email.delivered",
        created_at: createdAt,
        data: { email_id: "" },
      },
    },
    {
      label: "非字串的 email_id",
      body: {
        type: "email.delivered",
        created_at: createdAt,
        data: { email_id: 123 },
      },
    },
    {
      label: "缺少 created_at",
      body: {
        type: "email.delivered",
        data: { email_id: "re_1" },
      },
    },
    {
      label: "無效的 created_at",
      body: {
        type: "email.delivered",
        created_at: "not-a-date",
        data: { email_id: "re_1" },
      },
    },
  ])("無效輸入回傳 null（$label）", ({ body }) => {
    expect(parseResendEvent(body)).toBeNull()
  })
})

describe("判斷不可送達狀態", () => {
  it.each([
    { status: "delivered", expected: false },
    { status: "bounced", expected: true },
    { status: "complained", expected: false },
    { status: "suppressed", expected: true },
    { status: "failed", expected: true },
  ] as const)("狀態 $status 的不可送達判斷", ({ status, expected }) => {
    expect(isUndeliverable(status)).toBe(expected)
  })
})

describe("比較報告時間", () => {
  it("沒有已存記錄時回傳 true", () => {
    expect(isNewerReport(createdAt)).toBe(true)
  })

  it("已存記錄為 null 時回傳 true", () => {
    expect(isNewerReport(createdAt, null)).toBe(true)
  })

  it("報告時間較晚時回傳 true", () => {
    expect(
      isNewerReport("2026-12-22T03:00:01.000Z", {
        reported_at: createdAt,
      })
    ).toBe(true)
  })

  it("報告時間相同時回傳 false", () => {
    expect(isNewerReport(createdAt, { reported_at: createdAt })).toBe(false)
  })

  it("報告時間較早時回傳 false", () => {
    expect(
      isNewerReport("2026-12-22T02:59:59.000Z", {
        reported_at: createdAt,
      })
    ).toBe(false)
  })

  it("已存時間是 Date 物件時仍正確比較", () => {
    expect(
      isNewerReport("2026-12-22T03:00:01.000Z", {
        reported_at: new Date(createdAt),
      })
    ).toBe(true)
  })
})
