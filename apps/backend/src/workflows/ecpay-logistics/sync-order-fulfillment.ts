/**
 * 讓 Medusa 訂單的出貨狀態跟著綠界貨態走（只限有綠界物流單的訂單）。
 *
 *   綠界說包裹已交給超商（shipped／arrived）→ 建立出貨、標記已寄出
 *   綠界說客人已取貨（picked_up）            → 再標記已送達
 *   綠界說包裹退回（delivery_failed）         → 不動，由店家處理
 *
 * ## 和手動操作的關係
 *
 * 後台的「建立出貨／標記寄出／標記送達」照常可以用。這裡只補還沒做的步驟
 * （lib/fulfillment-plan.ts），已經手動做過的不會重做，所以可以重複執行。
 * 沒有綠界物流單的訂單（宅配、綠界連不上時）完全不會經過這裡。
 *
 * ## 升級 Medusa 時
 *
 * 這裡只呼叫 Medusa 公開的三個 workflow，就是後台那三個按鈕用的：
 * createOrderFulfillmentWorkflow、createOrderShipmentWorkflow、
 * markOrderFulfillmentAsDeliveredWorkflow。沒有改 Medusa 本身，也沒有直接寫它的
 * 資料表。升級後跑 integration-tests/http/logistics-fulfillment-sync.spec.ts
 * 就知道這三個的用法有沒有變。
 *
 * ## 出貨通知信
 *
 * 自動標記寄出時一律帶 no_notification，不走 Medusa 的 shipment.created 那封信；
 * 改由這裡寄一次，條件是「這次的寄出是系統標記的」而且還沒寄過
 * （shipped_email_sent_at）。店家手動標記寄出時，信由 subscribers/shipment-created.ts
 * 寄，這裡不會再寄第二封。事後才補齊（綠界已經顯示取貨）也不寄。
 *
 * ## 失敗
 *
 * 任何一步失敗都只記錄＋後台鈴鐺提醒一次，不影響貨態本身的記錄。
 * jobs/recheck-stale-logistics-orders.ts 每 6 小時會再對一次。
 */

import {
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
  getOrderDetailWorkflow,
  markOrderFulfillmentAsDeliveredWorkflow,
} from "@medusajs/core-flows"
import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { describeError } from "../../lib/describe-error"
import { notifyStaff } from "../../lib/notify-staff"
import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import {
  alignmentTarget,
  fulfillmentsToDeliver,
  fulfillmentsToShip,
  itemsLeftToFulfill,
} from "../../modules/ecpay-logistics/lib/fulfillment-plan"
import type { OrderForAlignment } from "../../modules/ecpay-logistics/lib/fulfillment-plan"
import type { LogisticsSemanticStage } from "../../modules/ecpay-logistics/lib/status-semantics"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"
import { formatLogisticsNumber } from "../steps/lib/order-status-view"
import { sendCvsShippedEmailWorkflow } from "./send-cvs-shipped-email"

export type SyncOrderFulfillmentInput = {
  /** ecpay_logistics_order 的 id */
  logisticsOrderId: string
}

export type SyncOrderFulfillmentResult = {
  status: "synced" | "skipped" | "failed"
  /** 這次實際補了哪幾步 */
  fulfilled: boolean
  shipped: boolean
  delivered: boolean
  emailed: boolean
  message?: string
}

type LogisticsOrderRow = {
  id: string
  order_id: string | null
  semantic_stage: LogisticsSemanticStage | null
  canceled_at: Date | string | null
  cvs_payment_no: string | null
  cvs_validation_no: string | null
  shipped_email_sent_at: Date | string | null
}

const ORDER_FIELDS = [
  "id",
  "status",
  "items.*",
  "fulfillments.id",
  "fulfillments.shipped_at",
  "fulfillments.delivered_at",
  "fulfillments.canceled_at",
  "fulfillments.items.line_item_id",
  "fulfillments.items.quantity",
]

type RawOrder = {
  status: string
  items?: Array<{
    id: string
    quantity: unknown
    fulfilled_quantity?: unknown
    detail?: { fulfilled_quantity?: unknown } | null
  }>
  fulfillments?: Array<{
    id: string
    shipped_at: string | Date | null
    delivered_at: string | Date | null
    canceled_at: string | Date | null
    items?: Array<{ line_item_id: string | null; quantity: unknown }>
  }>
}

async function loadOrder(
  container: MedusaContainer,
  orderId: string
): Promise<OrderForAlignment> {
  const { result } = await getOrderDetailWorkflow(container).run({
    input: { order_id: orderId, fields: ORDER_FIELDS },
  })
  const order = result as unknown as RawOrder

  return {
    status: order.status,
    items: (order.items ?? []).map((item) => ({
      id: item.id,
      quantity: Number(item.quantity),
      fulfilled_quantity: Number(
        item.detail?.fulfilled_quantity ?? item.fulfilled_quantity ?? 0
      ),
    })),
    fulfillments: (order.fulfillments ?? []).map((fulfillment) => ({
      id: fulfillment.id,
      shipped_at: fulfillment.shipped_at,
      delivered_at: fulfillment.delivered_at,
      canceled_at: fulfillment.canceled_at,
      items: (fulfillment.items ?? []).map((item) => ({
        line_item_id: item.line_item_id,
        quantity: Number(item.quantity),
      })),
    })),
  }
}

const NOTHING_DONE = {
  fulfilled: false,
  shipped: false,
  delivered: false,
  emailed: false,
}

async function syncOrderFulfillment(
  container: MedusaContainer,
  logisticsOrder: LogisticsOrderRow
): Promise<SyncOrderFulfillmentResult> {
  const orderId = logisticsOrder.order_id
  const target = alignmentTarget(logisticsOrder.semantic_stage)

  if (!orderId || logisticsOrder.canceled_at || !target.ship) {
    return { status: "skipped", ...NOTHING_DONE }
  }

  let order = await loadOrder(container, orderId)
  if (order.status === "canceled") {
    return { status: "skipped", ...NOTHING_DONE, message: "訂單已取消" }
  }

  const done = { ...NOTHING_DONE }

  const left = itemsLeftToFulfill(order)
  if (left.length) {
    await createOrderFulfillmentWorkflow(container).run({
      input: { order_id: orderId, items: left, no_notification: true },
    })
    done.fulfilled = true
    order = await loadOrder(container, orderId)
  }

  const trackingNumber = formatLogisticsNumber(
    logisticsOrder.cvs_payment_no,
    logisticsOrder.cvs_validation_no
  )

  for (const fulfillment of fulfillmentsToShip(order)) {
    await createOrderShipmentWorkflow(container).run({
      input: {
        order_id: orderId,
        fulfillment_id: fulfillment.id,
        items: fulfillment.items,
        // tracking_url 填 "#"：後台看到 "#" 會只顯示編號、不做成連結
        labels: trackingNumber
          ? [{ tracking_number: trackingNumber, tracking_url: "#", label_url: "#" }]
          : [],
        no_notification: true,
      },
    })
    done.shipped = true
  }

  if (target.deliver) {
    if (done.shipped) {
      order = await loadOrder(container, orderId)
    }
    for (const fulfillmentId of fulfillmentsToDeliver(order)) {
      await markOrderFulfillmentAsDeliveredWorkflow(container).run({
        input: { orderId, fulfillmentId, no_notification: true },
      })
      done.delivered = true
    }
  }

  if (
    done.shipped &&
    !target.deliver &&
    !logisticsOrder.shipped_email_sent_at
  ) {
    await sendCvsShippedEmailWorkflow(container).run({
      input: { orderId, cvsPaymentNo: logisticsOrder.cvs_payment_no },
    })
    await container
      .resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
      .markShippedEmailSent(logisticsOrder.id, new Date())
    done.emailed = true
  }

  return { status: "synced", ...done }
}

const syncOrderFulfillmentStep = createStep(
  "sync-order-fulfillment",
  async (input: SyncOrderFulfillmentInput, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

    const [logisticsOrder] = (await service.listEcpayLogisticsOrders({
      id: input.logisticsOrderId,
    })) as unknown as LogisticsOrderRow[]

    if (!logisticsOrder) {
      return new StepResponse<SyncOrderFulfillmentResult>({
        status: "skipped",
        ...NOTHING_DONE,
        message: "找不到物流單",
      })
    }

    try {
      const result = await syncOrderFulfillment(container, logisticsOrder)

      if (result.fulfilled || result.shipped || result.delivered) {
        logger.info(
          `[ecpay-logistics-sync] 訂單 ${logisticsOrder.order_id} 的出貨狀態已跟上綠界` +
            `（${logisticsOrder.semantic_stage}）：` +
            `建立出貨=${result.fulfilled}｜標記寄出=${result.shipped}｜` +
            `標記送達=${result.delivered}｜寄出貨信=${result.emailed}`
        )
      }

      return new StepResponse(result)
    } catch (error) {
      const message = describeError(error)
      logger.error(
        `[ecpay-logistics-sync] 訂單 ${logisticsOrder.order_id} 的出貨狀態沒辦法自動更新：${message}`
      )
      await notifyStaff(container, {
        // 同一張訂單只提醒一次，之後每次貨態更新或排程重試都不再響
        key: `logistics-sync-failed:${logisticsOrder.order_id}`,
        triggerType: "logistics.sync_failed",
        resourceId: logisticsOrder.order_id ?? undefined,
        resourceType: "order",
        title: "出貨狀態沒有自動更新",
        description:
          `訂單 ${logisticsOrder.order_id} 的綠界貨態已更新，但 Medusa 的出貨狀態沒辦法自動跟上` +
          `（${message}）。請到訂單頁手動建立出貨或標記寄出。`,
      })

      return new StepResponse<SyncOrderFulfillmentResult>({
        status: "failed",
        ...NOTHING_DONE,
        message,
      })
    }
  }
)

export const syncOrderFulfillmentWorkflow = createWorkflow(
  "sync-order-fulfillment",
  (input: SyncOrderFulfillmentInput) => {
    const result = syncOrderFulfillmentStep(input)
    return new WorkflowResponse(result)
  }
)
