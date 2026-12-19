/**
 * 推送後台提醒（站內小鈴鐺）。所有後台提醒都從這裡送，不要在別處直接呼叫
 * createNotifications 的 feed channel。
 *
 * 有給 key 時當作 idempotency_key：同一個 key 只會響一次，所以排程重跑、
 * 同一個問題被重複偵測，都不會洗版。沒給 key 就每次都提醒（例如客人每次
 * 要求取消訂單）。提醒失敗絕不能拖垮主流程，所以任何錯誤都只記 warning。
 */

import type {
  INotificationModuleService,
  Logger,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { describeError } from "./describe-error"

export type StaffAlert = {
  title: string
  description: string
  /** 同一個 key 只會提醒一次；不給就每次都提醒 */
  key?: string
  triggerType?: string
  resourceId?: string
  resourceType?: string
}

export async function notifyStaff(
  container: MedusaContainer,
  alert: StaffAlert
): Promise<void> {
  try {
    await container
      .resolve<INotificationModuleService>(Modules.NOTIFICATION)
      .createNotifications({
        to: "",
        channel: "feed",
        template: "admin-ui",
        ...(alert.triggerType ? { trigger_type: alert.triggerType } : {}),
        ...(alert.resourceId ? { resource_id: alert.resourceId } : {}),
        ...(alert.resourceType ? { resource_type: alert.resourceType } : {}),
        ...(alert.key ? { idempotency_key: alert.key } : {}),
        data: {
          title: alert.title,
          description: alert.description,
        },
      })
  } catch (error) {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(
        `[notify-staff] 推送後台提醒失敗（${alert.key ?? alert.title}）：${describeError(error)}`
      )
  }
}
