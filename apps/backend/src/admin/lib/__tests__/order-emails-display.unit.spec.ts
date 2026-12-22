/**
 * order-emails-display 的單元測試：信件標題、狀態徽章與台北時間格式化，
 * 每個分支都要走到（包含跨日與無法解析的日期）。
 */

import { emailBadge, emailHint, emailTitle, formatEmailTime } from "../order-emails-display"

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

describe("emailBadge 的送達結果", () => {
  it.each([
    { delivery: "delivered", label: "已送達", color: "green" },
    { delivery: "bounced", label: "被退信", color: "red" },
    { delivery: "suppressed", label: "Resend 未寄出", color: "red" },
    { delivery: "failed", label: "寄送失敗", color: "red" },
    { delivery: "complained", label: "被標成垃圾信", color: "orange" },
  ])(
    "success 且 delivery 為 $delivery 時顯示 $label，$color",
    ({ delivery, label, color }) => {
      expect(emailBadge("success", delivery)).toEqual({ label, color })
    }
  )

  it("success 且 delivery 為 null 時仍顯示已寄出", () => {
    expect(emailBadge("success", null)).toEqual({
      label: "已寄出",
      color: "green",
    })
  })

  it("success 且 delivery 是未知值時退回已寄出", () => {
    expect(emailBadge("success", "unknown")).toEqual({
      label: "已寄出",
      color: "green",
    })
  })

  it("failure 即使 delivery 是 delivered 也顯示寄送失敗", () => {
    expect(emailBadge("failure", "delivered")).toEqual({
      label: "寄送失敗",
      color: "red",
    })
  })
})

describe("emailHint", () => {
  it("failure 告知系統會自動再試，也可以重寄", () => {
    expect(emailHint({ status: "failure", delivery: null })).toBe(
      "系統會自動再試，也可以按「重寄」立刻再寄一次。"
    )
  })

  it("failed 可能是額度或網域問題，先建議重寄", () => {
    expect(emailHint({ status: "success", delivery: "failed" })).toBe(
      "Resend 沒有寄出這封信。可以按「重寄」再試，還是不行就用電話聯絡客人。"
    )
  })

  it.each(["bounced", "suppressed"])(
    "%s 給出電話聯絡提示",
    (delivery) => {
      expect(emailHint({ status: "success", delivery })).toBe(
        "這個信箱收不到信。請用電話聯絡客人，並確認 Email 有沒有打錯。"
      )
    }
  )

  it("complained 告知客人把信標成垃圾信", () => {
    expect(
      emailHint({ status: "success", delivery: "complained" })
    ).toBe("客人把這封信標成垃圾信，之後的信可能也收不到。")
  })

  it.each([
    { status: "success", delivery: "delivered" },
    { status: "success", delivery: null },
    { status: "pending", delivery: null },
  ])("status 為 $status、delivery 為 $delivery 時回傳 null", (email) => {
    expect(emailHint(email)).toBeNull()
  })
})
