import { createHash } from "node:crypto"

import type { INotificationModuleService, Logger, MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_ERP_SYNC } from "../../modules/neverland-erp-sync"
import {
  syncOrderToErp,
  type ErpOrderSyncItem,
} from "../../modules/neverland-erp-sync/lib/erp-client"
import type NeverlandErpSyncModuleService from "../../modules/neverland-erp-sync/service"

export type SyncOrderToErpInput = {
  order_id: string
}

export type SyncOrderToErpResult = {
  status: "completed" | "failed" | "skipped_already_synced"
  order_id: string
  reason?: string
}

/**
 * `items.*` 一定要用萬用字元整包要，不能拆成個別欄位（quantity 在
 * OrderItem，variant_sku／unit_price 在 OrderLineItem，混著單獨列名會
 * 讓 query.graph() 回傳沒有正確合併過的資料）——這是
 * get-order-by-merchant-trade-no.ts 已經實測驗證過的地雷，這裡沿用同一套
 * 安全欄位列法。variant_sku 是 OrderLineItem 建立當下的快照欄位（見
 * node_modules/@medusajs/order/dist/models/line-item.js），不需要另外查
 * variant 關聯。
 */
const ORDER_FIELDS = [
  "id",
  "display_id",
  "email",
  "currency_code",
  "items.*",
] as const

type OrderLineItemSnapshot = {
  variant_sku: string | null
  quantity: number
  unit_price: number | null
}

function hashInput(orderId: string, items: ErpOrderSyncItem[]): string {
  return createHash("sha256")
    .update(JSON.stringify({ orderId, items }))
    .digest("hex")
}

/**
 * 把訂單同步到 ERP（stockflow-erp）。
 *
 * ## 為什麼冪等鍵是 order_id，不是呼叫端傳進來的 operation_id
 *
 * 這個 workflow 只會被兩個地方呼叫：`src/api/ecpay/callback/route.ts`
 * 的 `maybeSyncOrderToErp`（付款確認成功那一刻）跟
 * `src/jobs/retry-failed-erp-sync.ts`（排程重試失敗的列）。兩者都是「同一筆
 * 訂單」重複呼叫的情境（綠界重送回呼是正常現象；排程重試本來就是同一張
 * 失敗紀錄一直重打），不需要呼叫端自己生冪等鍵，直接用 order_id 本身當
 * 唯一鍵最單純。
 *
 * ## 為什麼失敗只記錄、不 throw
 *
 * 呼叫端（`maybeSyncOrderToErp`）本身也不會讓錯誤往外拋——ERP 同步失敗
 * 不該讓已經確認成功的付款回呼跟著失敗。這裡回傳 `status: "failed"` 讓
 * 呼叫端自己決定要不要記 log，錯誤細節都寫進 `ErpOrderSync.failed_reason`
 * 供排程重試/人工查看。
 */
const syncOrderToErpStep = createStep(
  "sync-order-to-erp",
  async (
    input: SyncOrderToErpInput,
    { container }
  ): Promise<StepResponse<SyncOrderToErpResult>> => {
    const service =
      container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const [existing] = await service.listErpOrderSyncs({
      order_id: input.order_id,
    })

    if (existing?.status === "completed") {
      return new StepResponse({
        status: "skipped_already_synced",
        order_id: input.order_id,
      })
    }

    // 只有「這張訂單第一次嘗試同步」才推後台通知——`retry-failed-erp-sync.ts`
    // 每 15 分鐘會重打所有還在 failed/卡住 pending 的列，同一張訂單可能被
    // 重試幾十次，每次都推通知會洗版，管理員反而更容易忽略真正新的問題。
    // 第一次失敗就已經足夠讓人知道「這張訂單需要人工處理」，之後排程能不能
    // 自己修好是另一回事，不需要重複提醒。
    const isFirstAttempt = !existing

    // 先寫一筆 pending，再去做真正的外部呼叫——這樣即使伺服器在呼叫 ERP
    // 途中被中斷，排程重試（retry-failed-erp-sync.ts）也能靠這筆卡住的
    // pending 紀錄找到這張訂單，不會因為「根本沒留下紀錄」而永遠漏掉。
    const syncRecord = existing
      ? existing
      : (
          await service.createErpOrderSyncs([
            {
              order_id: input.order_id,
              status: "pending",
              input_hash: "",
              started_at: new Date(),
            },
          ])
        )[0]

    const { data: orders } = await query.graph({
      entity: "order",
      fields: [...ORDER_FIELDS],
      filters: { id: input.order_id },
    })

    const order = orders[0] as
      | { id: string; items: OrderLineItemSnapshot[] }
      | undefined

    if (!order) {
      const reason = `找不到訂單 ${input.order_id}`
      await recordResult(service, syncRecord.id, "failed", reason)
      if (isFirstAttempt) {
        await notifyAdminOfSyncFailure(container, input.order_id, reason)
      }
      return new StepResponse({
        status: "failed",
        order_id: input.order_id,
        reason,
      })
    }

    const missingSku = order.items.find((item) => !item.variant_sku)

    if (missingSku) {
      const reason = `訂單 ${input.order_id} 有品項沒有 SKU，無法同步到 ERP`
      await recordResult(service, syncRecord.id, "failed", reason)
      if (isFirstAttempt) {
        await notifyAdminOfSyncFailure(container, input.order_id, reason)
      }
      return new StepResponse({
        status: "failed",
        order_id: input.order_id,
        reason,
      })
    }

    const items: ErpOrderSyncItem[] = order.items.map((item) => ({
      sku: item.variant_sku as string,
      quantity: Number(item.quantity),
      unitPrice: item.unit_price !== null ? Number(item.unit_price) : undefined,
    }))

    const inputHash = hashInput(input.order_id, items)

    const result = await syncOrderToErp(container, { orderId: input.order_id, items })

    if (!result.ok) {
      await recordResult(
        service,
        syncRecord.id,
        "failed",
        result.reason,
        inputHash
      )
      if (isFirstAttempt) {
        await notifyAdminOfSyncFailure(container, input.order_id, result.reason)
      }
      return new StepResponse({
        status: "failed",
        order_id: input.order_id,
        reason: result.reason,
      })
    }

    await recordResult(service, syncRecord.id, "completed", null, inputHash)

    return new StepResponse({ status: "completed", order_id: input.order_id })
  }
)

/**
 * 推一則後台通知鈴鐺（feed channel），讓登入中的管理員直接在 Medusa 後台
 * 看到「這張訂單同步 ERP 失敗，需要人工處理」，不用特地去查
 * `erp_order_sync` 這張表才知道。
 *
 * `to: ""` 是 Medusa 官方 export-orders/export-products 也在用的廣播寫法
 * （見 @medusajs/core-flows 的 export-orders workflow）——不指定特定
 * 管理員 id，任何登入後台的人都看得到，不用維護「這則通知該推給哪個人」
 * 的名單。
 *
 * 刻意跟 email 分開處理，不透過 sendNotificationStep／
 * neverland-notification 那條路徑——這裡要的是「後台看得到」，不是
 * 「寄信打擾」，兩者是不同 channel、不同 provider（見 medusa-config.ts
 * 的 `@medusajs/medusa/notification-local`），沒有共用邏輯的必要。
 *
 * 失敗只記 log、不往外拋：通知推不出去不該讓「ERP 同步失敗」這件事本身
 * 的記錄跟著失敗——本末倒置。
 */
async function notifyAdminOfSyncFailure(
  container: MedusaContainer,
  orderId: string,
  reason: string
): Promise<void> {
  try {
    const notificationModuleService = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    await notificationModuleService.createNotifications([
      {
        to: "",
        channel: "feed",
        template: "admin-ui",
        data: {
          title: "訂單 ERP 同步失敗",
          description: `訂單 ${orderId} 同步 ERP 失敗：${reason}`,
        },
      },
    ])
  } catch (error) {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    logger.warn(
      `[sync-order-to-erp] 推送後台通知失敗（order ${orderId}）：` +
        `${error instanceof Error ? error.message : String(error)}`
    )
  }
}

async function recordResult(
  service: NeverlandErpSyncModuleService,
  syncRecordId: string,
  status: "completed" | "failed",
  failedReason: string | null,
  inputHash?: string
): Promise<void> {
  await service.updateErpOrderSyncs({
    selector: { id: syncRecordId },
    data: {
      status,
      failed_reason: failedReason,
      input_hash: inputHash ?? "",
      completed_at: new Date(),
    },
  })
}

export const syncOrderToErpWorkflow = createWorkflow(
  "sync-order-to-erp",
  (input: SyncOrderToErpInput) => {
    const result = syncOrderToErpStep(input)
    return new WorkflowResponse(result)
  }
)
