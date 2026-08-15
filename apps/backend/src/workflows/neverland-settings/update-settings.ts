import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_SETTINGS } from "../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../modules/neverland-settings/service"

export type UpdateSettingsInput = {
  group: string
  values: Record<string, unknown>
}

export type UpdateSettingsResult = {
  saved: string[]
  cleared: string[]
  rejected: string[]
}

/**
 * 寫入設定的步驟。
 *
 * 資料變更放在 workflow step 而不是直接寫在 API route 裡，是這個專案
 * eslint 設定強制的要求（@medusajs/no-service-mutations-in-api-route），
 * 也讓補償邏輯有地方放：這裡的 compensate 會在後續步驟失敗時把設定還原回
 * 變更前的值，避免留下改一半的狀態。
 */
const updateSettingsStep = createStep(
  "update-settings",
  async (input: UpdateSettingsInput, { container }) => {
    const service =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)

    // 先記下變更前的值，供 compensate 還原
    const previous = await service.getGroup(input.group)

    const result = await service.setGroup(input.group, input.values)

    return new StepResponse<UpdateSettingsResult, {
      group: string
      previous: Record<string, unknown>
      touched: string[]
    }>(result, {
      group: input.group,
      previous,
      touched: [...result.saved, ...result.cleared],
    })
  },
  async (compensateInput, { container }) => {
    if (!compensateInput) {
      return
    }

    const service =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)

    // 只還原這次真的動過的欄位。變更前不存在的欄位還原成空字串，
    // setGroup 會把空值視為「清除」，等於回到原本的不存在狀態。
    const restore: Record<string, unknown> = {}
    for (const key of compensateInput.touched) {
      restore[key] = compensateInput.previous[key] ?? ""
    }

    await service.setGroup(compensateInput.group, restore)
  }
)

export const updateNeverlandSettingsWorkflow = createWorkflow(
  "update-neverland-settings",
  (input: UpdateSettingsInput) => {
    const result = updateSettingsStep(input)
    return new WorkflowResponse(result)
  }
)
