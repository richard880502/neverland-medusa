/**
 * 送出「新訂單管理員通知」——推送後台設定進 neverland-admin-alert provider
 * 讀得到的行程內快取，然後呼叫 createNotifications()。跟
 * workflows/steps/send-notification.ts 是同一個模式，分開一份的原因見
 * modules/neverland-admin-alert/service.ts 開頭的說明：這是完全獨立於
 * 客人訂單信之外的第二條通知管道。
 *
 * 沒有設定收件人（to_email 空白）就直接跳過，不呼叫 provider——避免在
 * 管理員還沒設定這個功能時，每筆新訂單都在 log 留一筆「找不到收件人」
 * 之類的雜訊。
 */

import type { INotificationModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_SETTINGS } from "../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../modules/neverland-settings/service"
import { setAdminOrderAlertRuntimeConfig } from "../../modules/neverland-admin-alert/lib/runtime-config"
import type { NewOrderAlertProps } from "../../modules/neverland-admin-alert/emails/new-order-alert"

export type SendAdminOrderAlertInput = NewOrderAlertProps

export const sendAdminOrderAlertStep = createStep(
  "send-admin-order-alert",
  async (data: SendAdminOrderAlertInput, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

    let toEmail: string | undefined

    try {
      const settings =
        container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
      const stored = await settings.getGroup("admin_order_alert")
      setAdminOrderAlertRuntimeConfig(stored)
      toEmail = (stored.to_email as string | undefined) || process.env.ADMIN_ORDER_ALERT_TO_EMAIL
    } catch (error) {
      logger.warn(
        `[neverland-admin-alert] 載入後台設定失敗，本次新訂單通知將略過：${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return new StepResponse(null)
    }

    if (!toEmail) {
      return new StepResponse(null)
    }

    const notificationModuleService = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    const notification = await notificationModuleService.createNotifications([
      {
        to: toEmail,
        channel: "admin-order-alert",
        template: "new-order-alert",
        data: data as unknown as Record<string, unknown>,
      },
    ])

    return new StepResponse(notification)
  }
)
