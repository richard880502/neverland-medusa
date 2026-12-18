/**
 * settings-schema 的結構檢查：channels 的開關與欄位鍵必須真的存在，
 * 打錯字時後台會永遠判斷錯誤，而且不會有任何錯誤訊息。
 */

import { isSwitchOn, SETTINGS_SCHEMA } from "../settings-schema"

describe("SETTINGS_SCHEMA", () => {
  it("每個群組的 channels 都只用到群組內存在的欄位", () => {
    for (const group of SETTINGS_SCHEMA) {
      const fieldKeys = new Set(group.fields.map((field) => field.key))
      for (const channel of group.channels ?? []) {
        expect(channel.fields.length).toBeGreaterThan(0)
        const switchField = group.fields.find((field) => field.key === channel.switchKey)
        expect(switchField).toBeDefined()
        expect(switchField?.type).toBe("switch")
        for (const key of channel.fields) {
          expect(fieldKeys.has(key)).toBe(true)
        }
      }
    }
  })

  it("新訂單管理員通知：Discord 與 Email 各有一條可開關的通道", () => {
    const group = SETTINGS_SCHEMA.find((g) => g.key === "admin_order_alert")
    expect(group?.channels).toEqual([
      { switchKey: "discord_enabled", fields: ["discord_webhook_url"] },
      {
        switchKey: "email_enabled",
        fields: ["to_email", "from_email", "smtp_host", "smtp_port", "smtp_user", "smtp_password"],
      },
    ])
    for (const switchKey of ["discord_enabled", "email_enabled"]) {
      const field = group?.fields.find((f) => f.key === switchKey)
      expect(field?.type).toBe("switch")
      expect(field?.defaultValue).toBe("true")
    }
  })
})

describe("isSwitchOn", () => {
  it("依字串值與 defaultValue 判斷開關", () => {
    expect(isSwitchOn("admin_order_alert", "discord_enabled", "true")).toBe(true)
    expect(isSwitchOn("admin_order_alert", "discord_enabled", "false")).toBe(false)
    expect(isSwitchOn("admin_order_alert", "discord_enabled", undefined)).toBe(true)
    expect(isSwitchOn("admin_order_alert", "discord_enabled", "")).toBe(true)
    expect(isSwitchOn("admin_order_alert", "discord_enabled", null)).toBe(true)
  })

  it("沒有 defaultValue 的 switch 預設為關", () => {
    expect(isSwitchOn("admin_order_alert", "smtp_secure", undefined)).toBe(false)
  })

  it("找不到群組或欄位時丟錯", () => {
    expect(() => isSwitchOn("unknown_group", "discord_enabled", "true")).toThrow()
    expect(() => isSwitchOn("admin_order_alert", "unknown_field", "true")).toThrow()
  })
})
