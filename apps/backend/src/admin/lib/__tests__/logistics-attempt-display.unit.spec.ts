import {
  attemptBadge,
  attemptHint,
  type LogisticsAttempt,
} from "../logistics-attempt-display"
import { formatEmailTime } from "../order-emails-display"

const makeAttempt = (
  overrides: Partial<LogisticsAttempt> = {}
): LogisticsAttempt => ({
  status: "pending",
  attempts: 1,
  last_error: null,
  last_attempt_at: null,
  next_attempt_at: null,
  ...overrides,
})

describe("attemptBadge", () => {
  it("pending 顯示建立中（橘色）", () => {
    expect(attemptBadge("pending")).toEqual({
      label: "建立中",
      color: "orange",
    })
  })

  it("failed 顯示還沒建成（紅色）", () => {
    expect(attemptBadge("failed")).toEqual({
      label: "還沒建成",
      color: "red",
    })
  })

  it("rejected 顯示需要處理（紅色）", () => {
    expect(attemptBadge("rejected")).toEqual({
      label: "需要處理",
      color: "red",
    })
  })

  it("created 顯示已建立（綠色）", () => {
    expect(attemptBadge("created")).toEqual({
      label: "已建立",
      color: "green",
    })
  })
})

describe("attemptHint", () => {
  it("pending：請稍候再重新整理", () => {
    expect(attemptHint(makeAttempt({ status: "pending" }))).toBe(
      "正在向綠界建立，請稍候再重新整理。"
    )
  })

  it("created：不顯示提示", () => {
    expect(attemptHint(makeAttempt({ status: "created" }))).toBe("")
  })

  it("rejected：不會自動重試", () => {
    expect(
      attemptHint(
        makeAttempt({ status: "rejected", next_attempt_at: "2026-12-16T14:05:00.000Z" })
      )
    ).toBe("不會自動重試。排除問題後，按「建立物流單」再試一次。")
  })

  it("failed 且還有排定的重試時間：顯示下次時間", () => {
    const next_attempt_at = "2026-12-16T14:05:00.000Z"

    expect(
      attemptHint(
        makeAttempt({ status: "failed", next_attempt_at })
      )
    ).toBe(`系統會自動再試，下次約 ${formatEmailTime(next_attempt_at)}。`)
  })

  it("failed 但沒有排定的重試時間：請管理員手動再試", () => {
    expect(
      attemptHint(makeAttempt({ status: "failed", next_attempt_at: null }))
    ).toBe("已經停止自動重試，請按「建立物流單」再試一次。")
  })
})
