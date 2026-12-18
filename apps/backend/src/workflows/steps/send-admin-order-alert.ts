/**
 * 送出「新訂單管理員通知」——推送後台設定進 neverland-admin-alert provider
 * 讀得到的行程內快取。Email 與 Discord 各自有開關，預設為開啟；關掉某條管道時
 * 會保留其設定，但本次不送出。Discord 先送，因為它很快；SMTP 可能等到連線超時才結束，
 * Discord 失敗也不影響 Email。
 *
 * 沒有設定任何通知管道（to_email 與 Discord Webhook 都空白）就直接跳過，
 * 不呼叫 provider——避免在管理員還沒設定這個功能時，每筆新訂單都在 log 留一筆
 * 「找不到收件人」之類的雜訊。
 */

import type { INotificationModuleService, Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { describeError } from "../../lib/describe-error"
import { postDiscordWebhook } from "../../lib/discord-webhook"
import { NEVERLAND_SETTINGS } from "../../modules/neverland-settings"
import { isSwitchOn } from "../../modules/neverland-settings/settings-schema"
import type NeverlandSettingsModuleService from "../../modules/neverland-settings/service"
import {
  buildDiscordOrderAlert,
  resolveDiscordWebhookUrl,
} from "../../modules/neverland-admin-alert/lib/discord-order-alert"
import { setAdminOrderAlertRuntimeConfig } from "../../modules/neverland-admin-alert/lib/runtime-config"
import type { NewOrderAlertProps } from "../../modules/neverland-admin-alert/emails/new-order-alert"

export type SendAdminOrderAlertInput = NewOrderAlertProps

export const sendAdminOrderAlertStep = createStep(
  "send-admin-order-alert",
  async (data: SendAdminOrderAlertInput, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

    let toEmail: string | undefined
    let discordWebhookUrl: string | undefined

    try {
      const settings =
        container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
      const stored = await settings.getGroup("admin_order_alert")
      const discordOn = isSwitchOn("admin_order_alert", "discord_enabled", stored.discord_enabled)
      const emailOn = isSwitchOn("admin_order_alert", "email_enabled", stored.email_enabled)
      setAdminOrderAlertRuntimeConfig(stored)
      discordWebhookUrl = resolveDiscordWebhookUrl(stored)
      toEmail = (stored.to_email as string | undefined) || process.env.ADMIN_ORDER_ALERT_TO_EMAIL
    } catch (error) {
      logger.warn(
        `[neverland-admin-alert] 載入後台設定失敗，本次新訂單通知將略過：${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return new StepResponse(null)
    }

    if (discordOn && discordWebhookUrl) {
      try {
        await postDiscordWebhook(discordWebhookUrl, buildDiscordOrderAlert(data))
      } catch (error) {
        logger.warn(
          `[neverland-admin-alert] Discord 新訂單通知沒有送出（訂單 ${data.orderCode}）：${describeError(error)}`
        )
      }
    }

    if (!emailOn) {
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
