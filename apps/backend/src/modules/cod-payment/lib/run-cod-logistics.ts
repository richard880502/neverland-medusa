import type { MedusaContainer } from "@medusajs/framework/types"

import { createLogisticsForOrderWorkflow } from "../../../workflows/ecpay-logistics/create-logistics-for-order"
import { syncOrderToErpWorkflow } from "../../../workflows/neverland-erp-sync/sync-order-to-erp"
import { isCodOrder } from "./is-cod-order"

type Logger = {
  info: (m: string) => void
  warn: (m: string) => void
  error: (m: string) => void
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

  try {
    // 沒建成會留下紀錄並自動重試，這裡不用處理結果
    await createLogisticsForOrderWorkflow(container).run({
      input: { orderId, trigger: "auto" },
    })
  } catch (error) {
    logger.error(
      `[cod-logistics] 建立代收物流單時發生未預期錯誤，請到訂單頁手動建立：` +
        `order=${orderId}｜錯誤=${error instanceof Error ? error.message : String(error)}`
    )
  }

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
