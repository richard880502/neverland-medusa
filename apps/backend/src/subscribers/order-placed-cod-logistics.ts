import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { runCodOrderPlaced } from "../modules/cod-payment/lib/run-cod-logistics"

/**
 * 貨到付款訂單成立後，建立「代收貨款」的綠界超商物流單（IsCollection=Y，
 * CollectionAmount=訂單總額）。預付訂單不在這裡處理，它們的物流單由
 * api/ecpay/callback/route.ts 在付款完成後建立（兩條路徑以付款 provider 互斥）。
 *
 * 物流單之後接著把訂單同步到 ERP（預付訂單在付款回呼同步，見
 * run-cod-logistics.ts 的 runCodOrderPlaced）。
 *
 * 獨立成一個 subscriber，不併進 order-placed.ts，避免兩件事互相拖累。
 */
export default async function orderPlacedCodLogisticsHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const locking = container.resolve(Modules.LOCKING)

  try {
    // 同一張訂單的事件重送／併發：鎖住後再檢查 alreadyCreatedId
    await locking.execute(
      `cod-logistics:${data.id}`,
      async () => {
        await runCodOrderPlaced(container, data.id, logger)
      },
      { timeout: 30 }
    )
  } catch (error) {
    logger.error(
      `[cod-logistics] 處理失敗，需人工補建物流單：order=${data.id}｜錯誤=${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
