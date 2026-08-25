/**
 * 手動重試「訂單同步到 ERP」的後台端點，給卡住的訂單一個不用乾等排程
 * （jobs/retry-failed-erp-sync.ts 每 15 分鐘掃一次）的人工補救管道——
 * 比照 src/api/admin/ecpay-logistics/orders/route.ts 的手動補建模式。
 *
 * 驗證由框架處理：Medusa 對整個 /admin 前綴掛了 authenticate，這裡不需要
 * 也不該自己加。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { NEVERLAND_ERP_SYNC } from "../../../../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../../../../modules/neverland-erp-sync/service"
import { syncOrderToErpWorkflow } from "../../../../workflows/neverland-erp-sync/sync-order-to-erp"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const service =
    req.scope.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)

  const query = req.query as Record<string, unknown>
  const status = query.status

  const filters =
    typeof status === "string" && status ? { status } : undefined

  const syncs = await service.listErpOrderSyncs(filters as never)

  res.json({ syncs })
}

interface RetryBody {
  order_id?: string
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const body = (req.body ?? {}) as RetryBody

  if (!body.order_id) {
    res.status(400).json({ message: "缺少必填欄位：order_id" })
    return
  }

  try {
    const { result } = await syncOrderToErpWorkflow(req.scope).run({
      input: { order_id: body.order_id },
    })

    res.json({ result })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error(`[erp-sync] 後台手動重試失敗：order=${body.order_id}｜${message}`)
    res.status(400).json({ message })
  }
}
