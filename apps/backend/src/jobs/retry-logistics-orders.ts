/**
 * 補建沒建成的超商物流單。
 *
 * 只處理 next_attempt_at 到期的紀錄，也就是連不到綠界、或送到一半主機重啟的；
 * 綠界明確拒絕的不會自動重試。多久試一次、試到什麼時候，見
 * modules/ecpay-logistics/lib/create-retry.ts。
 *
 * 同一個排程不會重疊執行（Medusa 預設 concurrency: forbid）。
 */

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../modules/ecpay-logistics"
import type EcpayLogisticsModuleService from "../modules/ecpay-logistics/service"
import { createLogisticsForOrderWorkflow } from "../workflows/ecpay-logistics/create-logistics-for-order"

// 連不上時每張最多等 30 秒，一輪不要超過排程間隔太多；剩下的下一輪再做
const MAX_PER_RUN = 10

export default async function retryLogisticsOrdersJob(
  container: MedusaContainer
): Promise<void> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service =
    container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  const due = await service.listEcpayLogisticsAttempts(
    {
      status: ["pending", "failed"],
      next_attempt_at: { $lte: new Date() },
    },
    { take: MAX_PER_RUN, order: { next_attempt_at: "ASC" } }
  )

  if (!due.length) {
    return
  }

  let created = 0

  for (const { order_id: orderId } of due) {
    try {
      const { result } = await createLogisticsForOrderWorkflow(container).run({
        input: { orderId, trigger: "retry" },
      })

      if (result.status === "created") {
        created++
      }
    } catch (error) {
      logger.error(
        `[retry-logistics-orders] 補建時發生錯誤，下一輪再試：order=${orderId}｜${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  logger.info(
    `[retry-logistics-orders] 本輪執行完畢：待補建=${due.length}｜成功=${created}`
  )
}

export const config = {
  name: "retry-logistics-orders",
  schedule: "*/5 * * * *",
}
