/**
 * 客人信件的共用寄送邏輯：第一次寄、排程補寄、後台手動重寄都走這裡。
 *
 * 補寄靠 Medusa 內建的機制：用同一個 idempotency_key 再呼叫一次
 * createNotifications()，它只會重寄 failure 的紀錄，success 的會略過，
 * 並更新原本那一筆，不會多出新紀錄。
 */

import type {
  CreateNotificationDTO,
  INotificationModuleService,
  Logger,
  MedusaContainer,
  NotificationDTO,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { setNotificationRuntimeConfig } from "../../../modules/neverland-notification/lib/runtime-config"
import { NEVERLAND_SETTINGS } from "../../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../../modules/neverland-settings/service"

export const EMAIL_CHANNEL = "email"

/** 資料表裡有這兩個欄位，但官方型別沒有列出 */
export type EmailNotification = NotificationDTO & {
  idempotency_key?: string | null
  updated_at: string | Date
}

/** updateNotifications 由 MedusaService 產生，執行時存在，但官方型別沒有列出 */
type NotificationService = INotificationModuleService & {
  updateNotifications(
    data: { id: string; status: "failure" }[]
  ): Promise<NotificationDTO[]>
}

export const resolveNotifications = (container: MedusaContainer) =>
  container.resolve<NotificationService>(Modules.NOTIFICATION)

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/**
 * provider 是模組隔離的，讀不到後台設定，所以每次寄信前由這裡推進它的
 * 行程內快取（見 neverland-notification/lib/runtime-config.ts）。
 */
export async function loadEmailSettings(
  container: MedusaContainer
): Promise<void> {
  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    setNotificationRuntimeConfig(await settings.getGroup("notifications"))
  } catch (error) {
    // 讀不到後台設定不該讓通知信整條掛掉——provider 會退回環境變數。
    // 但要留紀錄，否則「後台改了沒生效」會變成無跡可循的問題。
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(
        `[neverland-notification] 載入後台設定失敗，本次送信將使用環境變數：${describeError(error)}`
      )
  }
}

/**
 * 寄信。寄不出去只記 log，不往外丟：Medusa 已經把信存成 failure，補寄排程會
 * 接手，訂單、付款、物流流程不該因為寄信失敗而中斷。
 *
 * 唯一會往外丟的情況是連紀錄都沒存到（例如資料庫錯誤），這時沒有東西能補寄，
 * 呼叫端必須知道。
 */
export async function deliverEmails(
  container: MedusaContainer,
  emails: CreateNotificationDTO[]
): Promise<NotificationDTO[]> {
  const notifications = resolveNotifications(container)

  await loadEmailSettings(container)

  try {
    return await notifications.createNotifications(emails)
  } catch (error) {
    const keys = emails.flatMap(({ idempotency_key }) => idempotency_key ?? [])

    if (keys.length) {
      const saved = await notifications.listNotifications({
        idempotency_key: keys,
      } as Parameters<NotificationService["listNotifications"]>[0])

      if (saved.length < keys.length) {
        throw error
      }
    }

    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .error(`[neverland-notification] 寄信失敗：${describeError(error)}`)

    return []
  }
}

/** 把一封沒寄成功的信再寄一次，回傳寄完之後的狀態 */
export async function retryEmail(
  container: MedusaContainer,
  email: EmailNotification
): Promise<NotificationDTO["status"]> {
  const notifications = resolveNotifications(container)

  // 卡在 pending 代表上次寄到一半伺服器就停了。Medusa 只重寄 failure，
  // 要先改狀態。
  if (email.status === "pending") {
    await notifications.updateNotifications([
      { id: email.id, status: "failure" },
    ])
  }

  const { attempts = 1 } = (email.provider_data ?? {}) as { attempts?: number }

  await deliverEmails(container, [
    {
      to: email.to,
      from: email.from,
      channel: email.channel,
      template: email.template,
      data: email.data,
      trigger_type: email.trigger_type,
      resource_id: email.resource_id,
      resource_type: email.resource_type,
      original_notification_id: email.original_notification_id,
      idempotency_key: email.idempotency_key,
      // 狀態沒變時資料庫不會更新 updated_at，補寄間隔要靠它，所以每次都寫入
      // 不同的內容
      provider_data: {
        attempts: attempts + 1,
        last_attempt_at: new Date().toISOString(),
      },
    } as CreateNotificationDTO,
  ])

  const { status } = await notifications.retrieveNotification(email.id)
  return status
}
