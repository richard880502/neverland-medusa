import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../modules/ecpay-logistics"
import { checkCancelEligibility } from "../modules/ecpay-logistics/lib/cancel"
import type { CancellableOrderLike } from "../modules/ecpay-logistics/lib/cancel"
import type EcpayLogisticsModuleService from "../modules/ecpay-logistics/service"
import { cancelEcpayLogisticsOrderWorkflow } from "../workflows/ecpay-logistics/cancel-logistics-order"

/**
 * 訂單取消時，一併取消綠界那邊還沒寄出的 7-ELEVEN 物流單。
 *
 * 2026-12-11 之前訂單取消不會動到物流單，綠界那邊會一直掛著「訂單處理中」
 * （見 workflows/ecpay-logistics/cancel-logistics-order.ts）。
 *
 * 全家／萊爾富／OK 沒有取消 API，這裡只記警告提醒人工到綠界後台處理。
 * 已到店、已取件的物流單 checkCancelEligibility 會擋下來，不會去取消。
 *
 * 失敗只記錄、不丟錯：訂單已經取消了，物流單取消失敗不該讓事件重跑或
 * 影響其他 subscriber，管理員可以在訂單頁按「取消物流單」重試。
 */
export default async function orderCanceledLogisticsHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  try {
    const rows = (await service.listEcpayLogisticsOrders({
      order_id: data.id,
    })) as unknown as Array<CancellableOrderLike & { merchant_trade_no: string }>

    for (const row of rows) {
      const eligibility = checkCancelEligibility(row)

      if (!eligibility.ok) {
        if (!row.canceled_at) {
          logger.warn(
            `[ecpay-logistics] 訂單 ${data.id} 已取消，但物流單 ${row.merchant_trade_no} ` +
              `沒有自動取消：${eligibility.reason}`
          )
        }
        continue
      }

      const { result } = await cancelEcpayLogisticsOrderWorkflow(container).run({
        input: {
          merchantTradeNo: row.merchant_trade_no,
          triggeredBy: "order.canceled",
        },
      })

      const log = result.success ? logger.info : logger.warn
      log.call(
        logger,
        `[ecpay-logistics] 訂單 ${data.id} 取消，物流單 ${row.merchant_trade_no}：${result.message}`
      )
    }
  } catch (error) {
    logger.error(
      `[ecpay-logistics] 訂單 ${data.id} 取消後處理物流單失敗，請到訂單頁手動取消物流單：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.canceled",
}
