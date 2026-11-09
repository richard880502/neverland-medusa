/**
 * 送出通知信的 step，同時負責把後台的通知信設定推進
 * `neverland-notification` provider 讀得到的行程內快取。
 *
 * 為什麼在這裡做，不是在 provider 裡自己查：provider（notification module）
 * 是模組隔離的，解析不到 `neverland_settings`（跟 ecpay-payment 的
 * runtime-config.ts 記錄的情況一樣）。這個 step 本身跑在 app scope，可以直接
 * 解析——跟 ecpay-logistics 的 workflow step 一樣（見該模組 lib/config.ts 的
 * 說明），不需要像綠界金流那樣另外掛 HTTP middleware，因為推送跟送信是
 * 同一次同步呼叫鏈，天然不會有競態問題。
 */

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { CreateNotificationDTO, INotificationModuleService, Logger } from "@medusajs/framework/types"

import { NEVERLAND_SETTINGS } from "../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../modules/neverland-settings/service"
import { setNotificationRuntimeConfig } from "../../modules/neverland-notification/lib/runtime-config"

export const sendNotificationStep = createStep(
  "send-notification",
  async (data: CreateNotificationDTO[], { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

    try {
      const settings =
        container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
      const stored = await settings.getGroup("notifications")
      setNotificationRuntimeConfig(stored)
    } catch (error) {
      // 讀不到後台設定不該讓訂單通知整條掛掉——provider 會退回環境變數。
      // 但要留紀錄，否則「後台改了沒生效」會變成無跡可循的問題。
      logger.warn(
        `[neverland-notification] 載入後台設定失敗，本次送信將使用環境變數：${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    const notificationModuleService = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    const notification = await notificationModuleService.createNotifications(data)
    return new StepResponse(notification)
  }
)
