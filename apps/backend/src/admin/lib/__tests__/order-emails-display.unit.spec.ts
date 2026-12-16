/**
 * order-emails-display 的單元測試：信件標題、狀態徽章與台北時間格式化，
 * 每個分支都要走到（包含跨日與無法解析的日期）。
 */

import { emailBadge, emailTitle, formatEmailTime } from "../order-emails-display"

describe("emailTitle", () => {
  it("order-placed 顯示成訂單確認信", () => {
    expect(emailTitle({ template: "order-placed", is_resend: false })).toBe(
      "訂單確認信"
    )
  })

  it("await-payment 顯示成待付款通知", () => {
    expect(emailTitle({ template: "await-payment", is_resend: false })).toBe(
      "待付款通知"
    )
  })

  it("order-shipped 顯示成出貨／到店通知", () => {
    expect(emailTitle({ template: "order-shipped", is_resend: false })).toBe(
      "出貨／到店通知"
    )
  })

  it("order-transfer-request 顯示成訂單認領確認信", () => {
    expect(
      emailTitle({ template: "order-transfer-request", is_resend: false })
    ).toBe("訂單認領確認信")
  })

  it("未知的模板名稱退回通知信", () => {
    expect(emailTitle({ template: "some-other-template", is_resend: false })).toBe(
      "通知信"
    )
  })

  it("模板名稱是 null 時退回通知信", () => {
    expect(emailTitle({ template: null, is_resend: false })).toBe("通知信")
  })

  it("人工重寄過的已知模板會附註（人工重寄）", () => {
    expect(emailTitle({ template: "order-placed", is_resend: true })).toBe(
      "訂單確認信（人工重寄）"
    )
  })

  it("人工重寄過的未知模板也會附註（人工重寄）", () => {
    expect(emailTitle({ template: null, is_resend: true })).toBe(
      "通知信（人工重寄）"
    )
  })
})

describe("emailBadge", () => {
  it("success 顯示已寄出，綠色", () => {
    expect(emailBadge("success")).toEqual({ label: "已寄出", color: "green" })
  })

  it("failure 顯示寄送失敗，紅色", () => {
    expect(emailBadge("failure")).toEqual({
      label: "寄送失敗",
      color: "red",
    })
  })

  it("pending 顯示寄送中，橘色", () => {
    expect(emailBadge("pending")).toEqual({ label: "寄送中", color: "orange" })
  })

  it("未知的狀態顯示狀態不明，灰色", () => {
    expect(emailBadge("bounced")).toEqual({ label: "狀態不明", color: "grey" })
  })

  it("空字串的狀態顯示狀態不明，灰色", () => {
    expect(emailBadge("")).toEqual({ label: "狀態不明", color: "grey" })
  })
})

describe("formatEmailTime", () => {
  it("把台北白天的時間格式化成年月日加時分", () => {
    expect(formatEmailTime("2026-12-16T06:05:00.000Z")).toBe("2026/12/16 14:05")
  })

  it("UTC 傍晚換算成台北時已經跨過午夜，算到隔天的 00:30", () => {
    expect(formatEmailTime("2026-12-15T16:30:00.000Z")).toBe("2026/12/16 00:30")
  })

  it("午夜是 00 而不是 24", () => {
    expect(formatEmailTime("2026-12-15T16:00:00.000Z")).toBe("2026/12/16 00:00")
  })

  it("個位數的時分會補零", () => {
    expect(formatEmailTime("2026-12-16T01:02:03.000Z")).toBe("2026/12/16 09:02")
  })

  it("無法解析的日期回傳空字串", () => {
    expect(formatEmailTime("不是日期")).toBe("")
  })

  it("空字串回傳空字串", () => {
    expect(formatEmailTime("")).toBe("")
  })
})
