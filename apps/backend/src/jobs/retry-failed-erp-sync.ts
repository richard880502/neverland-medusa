/**
 * 排程重試同步失敗的訂單到 ERP（stockflow-erp）。
 *
 * 失敗原因通常是暫時性的（ERP 剛好斷線），不需要人工介入，等下一輪
 * 排程自動重打就好。ERP 找不到 SKU 不是暫時性的：貨號以 ERP 為準，
 * 新站不會替 ERP 建商品，要在 ERP 建好貨號後才會成功——跟 expire-ecpay-async-orders.ts 同一種「掃描＋
 * 自我修復」的排程慣例。
 *
 * 也一併掃 `pending` 太久的列：正常情況下一筆 pending 會在同一次 workflow
 * 執行內很快變成 completed/failed，卡在 pending 超過這個排程週期，代表上次
 * 執行到一半伺服器就被中斷了，同樣需要重新嘗試。
 */

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { NEVERLAND_ERP_SYNC } from "../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../modules/neverland-erp-sync/service"
import { syncOrderToErpWorkflow } from "../workflows/neverland-erp-sync/sync-order-to-erp"

const STUCK_PENDING_AFTER_MS = 15 * 60 * 1000

export default async function retryFailedErpSyncJob(
  container: MedusaContainer
): Promise<void> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service =
    container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)

  const failed = await service.listErpOrderSyncs({ status: "failed" })
  const pending = await service.listErpOrderSyncs({ status: "pending" })

  const stuckPending = pending.filter(
    (row) =>
      row.started_at &&
      Date.now() - new Date(row.started_at).getTime() > STUCK_PENDING_AFTER_MS
  )

  const toRetry = [...failed, ...stuckPending]

  if (!toRetry.length) {
    return
  }

  let succeeded = 0
  let stillFailing = 0

  for (const row of toRetry) {
    const { result } = await syncOrderToErpWorkflow(container).run({
      input: { order_id: row.order_id },
    })

    if (
      result.status === "completed" ||
      result.status === "skipped_already_synced" ||
      result.status === "skipped_preorder_only"
    ) {
      succeeded++
    } else {
      stillFailing++
    }
  }

  logger.info(
    `[retry-failed-erp-sync] 本輪執行完畢：待重試=${toRetry.length}｜` +
      `成功=${succeeded}｜仍失敗=${stillFailing}`
  )
}

export const config = {
  name: "retry-failed-erp-sync",
  schedule: "*/15 * * * *",
}
