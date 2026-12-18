/**
 * settings-schema 的結構檢查：completeWhenAnyOf 裡的欄位鍵必須真的存在，
 * 打錯字時後台會永遠顯示「未完成」而且不會有任何錯誤訊息。
 */

import { SETTINGS_SCHEMA } from "../settings-schema"

describe("SETTINGS_SCHEMA", () => {
  it.each(SETTINGS_SCHEMA.filter((group) => group.completeWhenAnyOf).map((group) => [group.key, group]))(
    "%s 的 completeWhenAnyOf 只用到群組內存在的欄位",
    (_key, group) => {
      const fieldKeys = new Set(group.fields.map((field) => field.key))
      for (const keys of group.completeWhenAnyOf ?? []) {
        expect(keys.length).toBeGreaterThan(0)
        for (const key of keys) {
          expect(fieldKeys.has(key)).toBe(true)
        }
      }
    }
  )

  it("新訂單管理員通知：Discord 或 Email 任一條填好就算完成", () => {
    const group = SETTINGS_SCHEMA.find((g) => g.key === "admin_order_alert")
    expect(group?.completeWhenAnyOf).toEqual([
      ["discord_webhook_url"],
      ["to_email", "from_email", "smtp_host", "smtp_port", "smtp_user", "smtp_password"],
    ])
  })
})
