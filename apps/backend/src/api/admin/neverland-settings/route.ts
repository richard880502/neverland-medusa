/**
 * 後台設定的讀寫 API。
 *
 * 驗證由框架自動處理 -- Medusa 對整個 `/admin` 前綴掛了
 * `authenticate("user", ["bearer","session","api-key"])`（見
 * @medusajs/framework/dist/http/router.js），所以這裡不需要、也不該自己加。
 * （實測：不帶憑證存取 /admin/* 一律回 401。）
 *
 * 寫入走 workflow 而不是直接呼叫服務，是這個專案 eslint 規則強制的
 * （@medusajs/no-service-mutations-in-api-route），也讓失敗時有補償機制。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { NEVERLAND_SETTINGS } from "../../../modules/neverland-settings"
import {
  SETTINGS_SCHEMA,
  getSettingGroup,
} from "../../../modules/neverland-settings/settings-schema"
import type NeverlandSettingsModuleService from "../../../modules/neverland-settings/service"
import { updateNeverlandSettingsWorkflow } from "../../../workflows/neverland-settings/update-settings"

/** 每個設定值的來源，讓後台可以明確告訴使用者「這個值是哪來的」 */
type ValueSource = "database" | "env" | "default" | "empty"

interface ResolvedValue {
  value: string
  source: ValueSource
}

/**
 * GET -> 回傳欄位定義 + 每個欄位目前的值與來源。
 *
 * 為什麼要回傳「來源」：資料庫是空的時候會回退顯示環境變數的現值，
 * 使用者看到的是目前實際生效的設定而不是一片空白。但如果不標示來源，
 * 使用者會誤以為值已經存進資料庫了。標示出來，才知道按下儲存前後的差別。
 */
export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const service =
    req.scope.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)

  const groups = await Promise.all(
    SETTINGS_SCHEMA.map(async (group) => {
      const stored = await service.getGroup(group.key)

      const values: Record<string, ResolvedValue> = {}

      for (const field of group.fields) {
        const storedValue = stored[field.key]
        if (storedValue !== undefined && storedValue !== null && storedValue !== "") {
          values[field.key] = { value: String(storedValue), source: "database" }
          continue
        }

        const envValue = field.env ? process.env[field.env] : undefined
        if (envValue) {
          values[field.key] = { value: envValue, source: "env" }
          continue
        }

        if (field.defaultValue !== undefined) {
          values[field.key] = { value: field.defaultValue, source: "default" }
          continue
        }

        values[field.key] = { value: "", source: "empty" }
      }

      return { ...group, values }
    })
  )

  res.json({ groups })
}

/**
 * POST { group, values } -> 寫入設定。
 *
 * 服務層只接受 settings-schema.ts 有定義的欄位鍵（未定義的會被拒絕並回報），
 * 因為這是可寫入的端點，不限制鍵名等於讓人可以往設定表塞任意資料。
 */
export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const body = (req.body ?? {}) as {
    group?: string
    values?: Record<string, unknown>
  }

  const groupKey = body.group
  const values = body.values

  if (!groupKey || typeof groupKey !== "string") {
    res.status(400).json({ message: "缺少 group 參數" })
    return
  }

  if (!getSettingGroup(groupKey)) {
    res.status(400).json({ message: `未知的設定群組：${groupKey}` })
    return
  }

  if (!values || typeof values !== "object" || Array.isArray(values)) {
    res.status(400).json({ message: "values 必須是物件" })
    return
  }

  const { result } = await updateNeverlandSettingsWorkflow(req.scope).run({
    input: { group: groupKey, values },
  })

  if (result.rejected.length) {
    logger.warn(
      `[neverland-settings] 群組 ${groupKey} 收到未定義的欄位並已忽略：${result.rejected.join(", ")}`
    )
  }

  // 不把寫入的值回傳（沒必要，且避免金鑰在回應中多繞一圈）
  logger.info(
    `[neverland-settings] 已更新 ${groupKey}：儲存 ${result.saved.length} 項、` +
      `清除 ${result.cleared.length} 項`
  )

  res.json({
    group: groupKey,
    saved: result.saved,
    cleared: result.cleared,
    rejected: result.rejected,
  })
}
