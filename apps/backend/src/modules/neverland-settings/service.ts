import { MedusaError, MedusaService } from "@medusajs/framework/utils"

import NeverlandSetting from "./models/setting"
import { filterKnownKeys, getSettingGroup } from "./settings-schema"

/**
 * 通用設定的讀寫服務。
 *
 * MedusaService 會自動產生 `listNeverlandSettings` / `createNeverlandSettings` /
 * `updateNeverlandSettings` / `deleteNeverlandSettings` 等方法，這裡再包一層
 * 「以群組為單位」的 helper，讓呼叫端不用自己處理 `群組.欄位` 的字串拼接。
 */
class NeverlandSettingsModuleService extends MedusaService({
  NeverlandSetting,
}) {
  /**
   * 讀取某個群組目前存在資料庫裡的設定。
   *
   * **只回傳資料庫真正有的鍵** —— 不做環境變數回退。回退邏輯放在呼叫端
   * （API 路由與 payment provider），因為兩邊需要的回退行為不同：
   * API 要標示每個值的來源給使用者看，provider 只要合併後的最終值。
   */
  async getGroup(groupKey: string): Promise<Record<string, unknown>> {
    const prefix = `${groupKey}.`

    // 這張表的資料量是「設定項目數」等級（幾十筆），全撈再過濾比組 like 查詢單純。
    const rows = await this.listNeverlandSettings({})

    const result: Record<string, unknown> = {}
    for (const row of rows as Array<{ key: string; value: unknown }>) {
      if (row.key.startsWith(prefix)) {
        result[row.key.slice(prefix.length)] = row.value
      }
    }

    return result
  }

  /**
   * 寫入某個群組的設定（upsert）。
   *
   * 只寫入 settings-schema.ts 有定義的鍵；未定義的鍵會被丟棄並回報，
   * 避免這個可寫入的後台端點被塞進任意資料。
   *
   * 空字串視為「清除這個設定」→ 刪除該列，讓它回退到環境變數。
   * 這給使用者一個明確的「還原成預設」操作，而不是被迫留著錯誤的值。
   */
  async setGroup(
    groupKey: string,
    values: Record<string, unknown>
  ): Promise<{ saved: string[]; cleared: string[]; rejected: string[] }> {
    if (!getSettingGroup(groupKey)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `未知的設定群組：${groupKey}`
      )
    }

    const { known, unknown } = filterKnownKeys(groupKey, values)

    const existing = await this.listNeverlandSettings({})
    const existingKeys = new Set(
      (existing as Array<{ key: string }>).map((r) => r.key)
    )

    const saved: string[] = []
    const cleared: string[] = []

    for (const [field, rawValue] of Object.entries(known)) {
      const fullKey = `${groupKey}.${field}`
      const isEmpty = rawValue === "" || rawValue === null || rawValue === undefined

      if (isEmpty) {
        if (existingKeys.has(fullKey)) {
          await this.deleteNeverlandSettings([fullKey])
          cleared.push(field)
        }
        continue
      }

      // 一律以字串儲存（見 models/setting.ts 的說明）
      const value = String(rawValue)

      if (existingKeys.has(fullKey)) {
        // 主鍵是 key 而不是 id，所以要用 selector 形式指定要更新哪一列
        await this.updateNeverlandSettings({
          selector: { key: fullKey },
          data: { value },
        })
      } else {
        await this.createNeverlandSettings([{ key: fullKey, value }])
      }
      saved.push(field)
    }

    return { saved, cleared, rejected: unknown }
  }
}

export default NeverlandSettingsModuleService
