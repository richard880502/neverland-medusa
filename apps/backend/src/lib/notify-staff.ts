/**
 * 推送後台提醒（站內小鈴鐺）。
 *
 * idempotency_key 用呼叫端給的 key：同一個 key 只會響一次，所以排程重跑、
 * 同一個問題被重複偵測，都不會洗版。提醒失敗絕不能拖垮主流程，所以任何
 * 錯誤都只記 warning。
 */

import type {
  INotificationModuleService,
  Logger,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { describeError } from "./describe-error"

export async function notifyStaff(
  container: MedusaContainer,
  alert: {
    key: string
    triggerType: string
    resourceId: string
    resourceType: string
    title: string
    description: string
  }
): Promise<void> {
  try {
    await container
      .resolve<INotificationModuleService>(Modules.NOTIFICATION)
      .createNotifications({
        to: "",
        channel: "feed",
        template: "admin-ui",
        trigger_type: alert.triggerType,
        resource_id: alert.resourceId,
        resource_type: alert.resourceType,
        idempotency_key: alert.key,
        data: {
          title: alert.title,
          description: alert.description,
        },
      })
  } catch (error) {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(
        `[notify-staff] 推送後台提醒失敗（${alert.key}）：${describeError(error)}`
      )
  }
}
