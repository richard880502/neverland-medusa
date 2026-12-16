/**
 * 補寄沒寄成功的客人信件。
 *
 * 主機對外網路會時通時斷（2026-12-16 連不到 Resend 好幾個小時），信寄不出去時
 * Medusa 會留下 failure 紀錄，這裡每 5 分鐘找出來再寄。多久寄一次、寄到什麼
 * 時候為止，見 lib/email-retry-policy.ts。
 *
 * 同一個排程不會重疊執行（Medusa 預設 concurrency: forbid）。
 */

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { retryFailedEmailsWorkflow } from "../workflows/retry-failed-emails"

export default async function retryFailedEmailsJob(
  container: MedusaContainer
): Promise<void> {
  const { result } = await retryFailedEmailsWorkflow(container).run()

  if (!result.retried) {
    return
  }

  container
    .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    .info(
      `[retry-failed-emails] 本輪執行完畢：待補寄=${result.retried}｜` +
        `成功=${result.sent}｜仍失敗=${result.failed}`
    )
}

export const config = {
  name: "retry-failed-emails",
  schedule: "*/5 * * * *",
}
