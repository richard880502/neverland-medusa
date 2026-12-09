import { Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"

import { createEcpayLogisticsOrderWorkflow } from "../../../workflows/ecpay-logistics/create-logistics-order"
import { getEcpayLogisticsContextForOrderWorkflow } from "../../../workflows/ecpay-logistics/get-logistics-context-for-order"
import { syncOrderToErpWorkflow } from "../../../workflows/neverland-erp-sync/sync-order-to-erp"
import { decideCodLogistics } from "./decide-cod-logistics"
import { isCodOrder } from "./is-cod-order"

type Logger = {
  info: (m: string) => void
  warn: (m: string) => void
  error: (m: string) => void
}

/** 失敗時在訂單 metadata 留記號，讓店務在後台看得到要人工補建 */
async function flagFailure(
  container: MedusaContainer,
  orderId: string,
  reason: string
) {
  try {
    const orderModule = container.resolve(Modules.ORDER)
    const order = await orderModule.retrieveOrder(orderId, {
      select: ["id", "metadata"],
    })
    await orderModule.updateOrders(orderId, {
      metadata: {
        ...((order.metadata ?? {}) as Record<string, unknown>),
        cod_logistics_error: reason,
      },
    })
  } catch {
    // 記號寫不進去不影響主流程，log 已經有了
  }
}

/**
 * order.placed 時處理貨到付款訂單：建代收物流單，再同步到 ERP。
 *
 * 預付訂單的 ERP 同步在 api/ecpay/callback/route.ts（付款確認那一刻）；
 * 貨到付款沒有付款回呼，訂單成立當下就是「確定要出貨」的時間點，所以在
 * 這裡同步。syncOrderToErpWorkflow 以 order_id 冪等（重送事件只會得到
 * skipped_already_synced），失敗會被 jobs/retry-failed-erp-sync.ts 重試。
 * 非 COD 訂單兩件事都不做。
 */
export async function runCodOrderPlaced(
  container: MedusaContainer,
  orderId: string,
  logger: Logger
): Promise<void> {
  const isCod = await isCodOrder(container, orderId)

  if (!isCod) {
    return
  }

  await runCodLogistics(container, orderId, logger, isCod)
  await syncCodOrderToErp(container, orderId, logger)
}

async function syncCodOrderToErp(
  container: MedusaContainer,
  orderId: string,
  logger: Logger
): Promise<void> {
  try {
    const { result } = await syncOrderToErpWorkflow(container).run({
      input: { order_id: orderId },
    })

    if (result.status === "failed") {
      logger.warn(
        `[erp-sync] 貨到付款訂單同步到 ERP 失敗，等排程重試：order=${orderId}｜` +
          `原因=${result.reason ?? "-"}`
      )
    }
  } catch (error) {
    logger.warn(
      `[erp-sync] 貨到付款訂單呼叫 ERP 同步時發生未預期錯誤：order=${orderId}｜` +
        `錯誤=${error instanceof Error ? error.message : String(error)}`
    )
  }
}

export async function runCodLogistics(
  container: MedusaContainer,
  orderId: string,
  logger: Logger,
  knownIsCod?: boolean
): Promise<void> {
  const isCod = knownIsCod ?? (await isCodOrder(container, orderId))

  // 非 COD 不查物流上下文，直接略過
  const context = isCod
    ? (
        await getEcpayLogisticsContextForOrderWorkflow(container).run({
          input: { orderId },
        })
      ).result
    : null

  const decision = decideCodLogistics({ isCod, context })

  if (decision.action === "skip") {
    if (decision.reason === "already_created") {
      logger.info(`[cod-logistics] 已建過物流單，略過：order=${orderId}`)
    }
    return
  }

  if (decision.action === "error") {
    logger.error(
      `[cod-logistics] 貨到付款訂單無法建立物流單，需人工處理：order=${orderId}｜原因=${decision.reason}`
    )
    await flagFailure(container, orderId, decision.reason)
    return
  }

  try {
    const { result } = await createEcpayLogisticsOrderWorkflow(container).run({
      input: { orderId, ...decision.input },
    })
    logger.info(
      `[cod-logistics] 建立代收物流單成功：order=${orderId}｜` +
        `CollectionAmount=${decision.input.collectionAmount}｜` +
        `綠界物流交易編號=${result.allPayLogisticsId}`
    )
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    logger.error(
      `[cod-logistics] 建立代收物流單失敗，綠界端可能已有孤兒物流單，需人工核對：order=${orderId}｜錯誤=${reason}`
    )
    await flagFailure(container, orderId, reason)
  }
}
