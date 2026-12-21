import { createHash } from "node:crypto"

import type { Logger, MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { notifyStaff } from "../../lib/notify-staff"
import { isPreorderLine, loadPreorderVariantIds } from "../../lib/preorder"
import { NEVERLAND_ERP_SYNC } from "../../modules/neverland-erp-sync"
import {
  buildErpItems,
  isKit,
  type KitComponent,
} from "../../modules/neverland-erp-sync/lib/build-erp-items"
import {
  syncOrderToErp,
  type ErpOrderSyncItem,
} from "../../modules/neverland-erp-sync/lib/erp-client"
import type NeverlandErpSyncModuleService from "../../modules/neverland-erp-sync/service"

export type SyncOrderToErpInput = {
  order_id: string
}

export type SyncOrderToErpResult = {
  status: "completed" | "failed" | "skipped_already_synced" | "skipped_preorder_only"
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
  variant_id: string | null
  variant_sku: string | null
  quantity: number
  unit_price: number | null
}

type VariantInventoryLink = {
  variant_id: string
  required_quantity: number
  inventory?: { sku?: string | null } | null
}

type VariantPrices = {
  sku: string | null
  prices?: Array<{
    amount: number
    currency_code: string
    price_list_id?: string | null
    rules_count?: number | null
  }> | null
}

/**
 * 查每個規格連到哪些庫存項目（Medusa 的「組合庫存」inventory kit）。
 *
 * 套裝規格（例如 Motion Track 黑套裝 S＝外套＋褲子）連兩個庫存項目，
 * ERP 只認得單件貨號，所以同步時要拆開送（build-erp-items.ts）。
 * 一般規格只連一個同 SKU 的庫存項目，照舊送規格 SKU。
 *
 * 只連一個庫存項目、但那個項目沒有 SKU 的規格不放進對照表——維持
 * 以前「送規格 SKU」的行為，不因為庫存項目資料不完整就讓同步失敗。
 * 套裝零件的單買價格當作分攤套裝售價的權重；查不到就平均分攤。
 *
 * 查詢本身出錯時記警告、回傳空表＝退回「照規格 SKU 送」的舊行為：一般
 * 訂單不會因為這段新查詢壞掉而同步失敗；套裝訂單則會在 ERP 端因為套裝
 * 貨號沒有庫存而失敗，照常進重試與後台通知。
 */
export async function loadKitComponents(
  query: RemoteQueryFunction,
  logger: Logger,
  lines: OrderLineItemSnapshot[],
  currencyCode: string
): Promise<Map<string, KitComponent[]>> {
  const variantIds = [
    ...new Set(lines.map((line) => line.variant_id).filter((id): id is string => !!id)),
  ]
  const componentsByVariantId = new Map<string, KitComponent[]>()
  if (!variantIds.length) {
    return componentsByVariantId
  }

  let links: VariantInventoryLink[]
  try {
    const { data } = await query.graph({
      entity: "product_variant_inventory_items",
      fields: ["variant_id", "required_quantity", "inventory.sku"],
      filters: { variant_id: variantIds },
    })
    links = data as VariantInventoryLink[]
  } catch (error) {
    logger.warn(
      `[erp-sync] 查不到規格的庫存項目，照規格 SKU 送 ERP：${
        error instanceof Error ? error.message : String(error)
      }`
    )
    return componentsByVariantId
  }

  const linksByVariant = new Map<string, VariantInventoryLink[]>()
  for (const link of links) {
    const list = linksByVariant.get(link.variant_id) ?? []
    list.push(link)
    linksByVariant.set(link.variant_id, list)
  }

  for (const [variantId, variantLinks] of linksByVariant) {
    if (variantLinks.length === 1 && !variantLinks[0].inventory?.sku) {
      continue
    }
    componentsByVariantId.set(
      variantId,
      variantLinks.map((link) => ({
        sku: link.inventory?.sku ?? "",
        requiredQuantity: Number(link.required_quantity) || 1,
      }))
    )
  }

  const kitSkus = new Set<string>()
  for (const line of lines) {
    const components = line.variant_id ? componentsByVariantId.get(line.variant_id) : undefined
    if (line.variant_sku && isKit(line.variant_sku, components)) {
      components!.forEach((component) => component.sku && kitSkus.add(component.sku))
    }
  }
  if (!kitSkus.size) {
    return componentsByVariantId
  }

  try {
    const { data: variants } = await query.graph({
      entity: "variant",
      fields: [
        "sku",
        "prices.amount",
        "prices.currency_code",
        "prices.price_list_id",
        "prices.rules_count",
      ],
      filters: { sku: [...kitSkus] },
    })
    const weightBySku = new Map<string, number>()
    for (const variant of variants as VariantPrices[]) {
      const basePrices = (variant.prices ?? []).filter(
        (price) =>
          price.currency_code?.toLowerCase() === currencyCode.toLowerCase() &&
          !price.price_list_id &&
          !(Number(price.rules_count) > 0)
      )
      if (variant.sku && basePrices.length) {
        weightBySku.set(variant.sku, Math.min(...basePrices.map((price) => Number(price.amount))))
      }
    }
    for (const components of componentsByVariantId.values()) {
      for (const component of components) {
        const weight = weightBySku.get(component.sku)
        if (weight !== undefined) {
          component.priceWeight = weight
        }
      }
    }
  } catch (error) {
    logger.warn(
      `[erp-sync] 查不到套裝零件的單買價格，改成平均分攤：${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  return componentsByVariantId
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
      | { id: string; currency_code: string; items: OrderLineItemSnapshot[] }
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

    // 預購品項不送 ERP（docs/preorder.md）
    let preorderVariantIds: Set<string>
    try {
      preorderVariantIds = await loadPreorderVariantIds(
        query,
        order.items.map((item) => item.variant_id)
      )
    } catch (error) {
      const reason = `訂單 ${input.order_id} 查不到哪些品項是預購，先不同步：${
        error instanceof Error ? error.message : String(error)
      }`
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

    const erpLines = order.items.filter((item) => !isPreorderLine(item, preorderVariantIds))
    if (!erpLines.length) {
      // 整張都是預購：ERP 沒有這張訂單的任何東西，刪掉同步紀錄，取消訂單時才不會去 ERP 沖銷
      await service.deleteErpOrderSyncs(syncRecord.id)
      return new StepResponse({
        status: "skipped_preorder_only",
        order_id: input.order_id,
      })
    }

    const missingSku = erpLines.find((item) => !item.variant_sku)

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

    // 套裝（組合庫存）拆成零件貨號送 ERP；同一個貨號合併成一行。
    let items: ErpOrderSyncItem[]
    try {
      const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      const componentsByVariantId = await loadKitComponents(
        query,
        logger,
        erpLines,
        order.currency_code ?? "twd"
      )
      items = buildErpItems(
        erpLines.map((item) => ({
          variantId: item.variant_id ?? null,
          variantSku: item.variant_sku as string,
          quantity: Number(item.quantity),
          unitPrice:
            item.unit_price !== null && item.unit_price !== undefined
              ? Number(item.unit_price)
              : undefined,
        })),
        componentsByVariantId
      )
    } catch (error) {
      const reason = `訂單 ${input.order_id} 的套裝品項無法換算成 ERP 貨號：${
        error instanceof Error ? error.message : String(error)
      }`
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
  await notifyStaff(container, {
    title: "訂單 ERP 同步失敗",
    description: `訂單 ${orderId} 同步 ERP 失敗：${reason}`,
  })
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
