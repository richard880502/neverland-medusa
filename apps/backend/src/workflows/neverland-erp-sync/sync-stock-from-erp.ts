import {
  createInventoryLevelsWorkflow,
  updateInventoryLevelsWorkflow,
} from "@medusajs/core-flows"
import type {
  IInventoryService,
  ILockingModule,
  INotificationModuleService,
  IStockLocationService,
  Logger,
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_ERP_SYNC } from "../../modules/neverland-erp-sync"
import { buildErpItems } from "../../modules/neverland-erp-sync/lib/build-erp-items"
import { fetchErpInventory } from "../../modules/neverland-erp-sync/lib/erp-client"
import { planStockSync, type StockSyncAdjustment } from "../../modules/neverland-erp-sync/lib/plan-stock-sync"
import type NeverlandErpSyncModuleService from "../../modules/neverland-erp-sync/service"
import { loadKitComponents } from "./sync-order-to-erp"

const STOCK_LOCATION_NAME = "Taiwan Warehouse"
const LARGE_DECREASE_THRESHOLD = 10

export type SyncStockFromErpInput = { skus?: string[]; dry_run?: boolean }
export type SyncStockFromErpResult = {
  status: "completed" | "failed"
  adjustments: StockSyncAdjustment[]
  reason?: string
}

type OrderLine = {
  variant_id: string | null
  variant_sku: string | null
  quantity: number
  unit_price: number | null
}

type PendingOrder = {
  id: string
  currency_code: string
  canceled_at: string | null
  items: OrderLine[]
}

async function loadUnsyncedBySku(
  container: MedusaContainer,
  query: RemoteQueryFunction,
  logger: Logger
) {
  const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
  const syncs = await service.listErpOrderSyncs({})
  const completed = new Set(
    syncs.filter((sync) => sync.status === "completed").map((sync) => sync.order_id)
  )
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "currency_code", "canceled_at", "items.*"],
    filters: { canceled_at: null },
  })
  const orders = (data as PendingOrder[]).filter((order) => !completed.has(order.id))
  const allLines = orders.flatMap((order) => order.items ?? [])
  const components = await loadKitComponents(
    query,
    logger,
    allLines,
    orders[0]?.currency_code ?? "twd"
  )
  const totals = new Map<string, number>()
  for (const order of orders) {
    const lines = (order.items ?? []).filter((line) => line.variant_sku)
    const items = buildErpItems(
      lines.map((line) => ({
        variantId: line.variant_id,
        variantSku: line.variant_sku as string,
        quantity: Number(line.quantity),
        unitPrice: line.unit_price == null ? undefined : Number(line.unit_price),
      })),
      components
    )
    for (const item of items) {
      totals.set(item.sku, (totals.get(item.sku) ?? 0) + item.quantity)
    }
  }
  return totals
}

async function createFeedNotification(
  container: MedusaContainer,
  title: string,
  description: string
) {
  try {
    const notifications = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    await notifications.createNotifications([{
      to: "",
      channel: "feed",
      template: "admin-ui",
      data: { title, description },
    }])
  } catch {
    // Inventory reconciliation must not fail only because the admin feed is unavailable.
  }
}

const syncStockFromErpStep = createStep<SyncStockFromErpInput, SyncStockFromErpResult, undefined>(
  "sync-stock-from-erp",
  async (input: SyncStockFromErpInput, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const locking = container.resolve<ILockingModule>(Modules.LOCKING)
    const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
    const run = input.dry_run
      ? null
      : (await service.createErpStockSyncRuns([{
          status: "running",
          scope: input.skus?.length ? "partial" : "full",
          requested_skus: input.skus?.length ? JSON.stringify([...new Set(input.skus)]) : null,
          started_at: new Date(),
        }]))[0]

    try {
      const result = await locking.execute(
        "neverland:erp-stock-sync",
        async (): Promise<SyncStockFromErpResult> => {
          const erp = await fetchErpInventory(container, input.skus)
          if (!erp.ok) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, erp.reason)

          const inventory = container.resolve<IInventoryService>(Modules.INVENTORY)
          const stockLocation = container.resolve<IStockLocationService>(Modules.STOCK_LOCATION)
          const locations = await stockLocation.listStockLocations({ name: STOCK_LOCATION_NAME })
          const location = locations[0]
          if (!location) {
            throw new MedusaError(
              MedusaError.Types.UNEXPECTED_STATE,
              `找不到庫存地點 ${STOCK_LOCATION_NAME}`
            )
          }

          const skus = erp.items.map((item) => item.sku)
          const inventoryItems = skus.length
            ? await inventory.listInventoryItems({ sku: skus })
            : []
          const inventorySkuSet = new Set(inventoryItems.map((item) => item.sku).filter(Boolean))
          const missingItems = erp.items.filter((item) => !inventorySkuSet.has(item.sku))
          const existingCandidates = erp.items.length
            ? await service.listErpProductCandidates({ sku: erp.items.map((item) => item.sku) })
            : []
          const candidateBySku = new Map<string, (typeof existingCandidates)[number]>(
            existingCandidates.map((item) => [item.sku, item])
          )
          for (const item of erp.items) {
            const existing = candidateBySku.get(item.sku)
            if (!existing) continue
            if (!input.dry_run) await service.updateErpProductCandidates({
              selector: { id: existing.id },
              data: {
                name: item.name,
                size: item.size,
                list_price: item.listPrice,
                erp_active: item.active,
                warehouse: item.warehouse,
              },
            })
          }
          let newCandidateCount = 0
          for (const item of missingItems) {
            const existing = candidateBySku.get(item.sku)
            if (!existing && !input.dry_run) {
              await service.createErpProductCandidates([{
                sku: item.sku,
                name: item.name,
                size: item.size,
                list_price: item.listPrice,
                erp_active: item.active,
                warehouse: item.warehouse,
                status: "pending",
                first_seen_at: new Date(),
              }])
              newCandidateCount++
            }
          }
          if (newCandidateCount && !input.dry_run) {
            await createFeedNotification(
              container,
              "ERP 有新商品待上架",
              `發現 ${newCandidateCount} 個新貨號，請到「ERP 新商品」確認是否建立草稿。`
            )
          }
          const levels = inventoryItems.length
            ? await inventory.listInventoryLevels({
                inventory_item_id: inventoryItems.map((item) => item.id),
                location_id: location.id,
              })
            : []
          const levelByItem = new Map<string, (typeof levels)[number]>(
            levels.map((level) => [level.inventory_item_id, level])
          )
          const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
          const unsyncedBySku = await loadUnsyncedBySku(container, query, logger)
          const adjustments = planStockSync(
            erp.items,
            inventoryItems.flatMap((item) => {
              const level = levelByItem.get(item.id)
              if (!item.sku) return []
              return [{
                sku: item.sku,
                inventoryItemId: item.id,
                locationId: location.id,
                stockedQuantity: Number(level?.stocked_quantity ?? 0),
                reservedQuantity: Number(level?.reserved_quantity ?? 0),
              }]
            }),
            unsyncedBySku
          )

          if (adjustments.length && !input.dry_run) {
            const toCreate = adjustments.filter(
              (adjustment) => !levelByItem.has(adjustment.inventoryItemId)
            )
            const toUpdate = adjustments.filter(
              (adjustment) => levelByItem.has(adjustment.inventoryItemId)
            )
            if (toCreate.length) {
              await createInventoryLevelsWorkflow(container).run({
                input: { inventory_levels: toCreate.map((adjustment) => ({
                  inventory_item_id: adjustment.inventoryItemId,
                  location_id: adjustment.locationId,
                  stocked_quantity: adjustment.stockedQuantity,
                })) },
              })
            }
            if (toUpdate.length) {
              await updateInventoryLevelsWorkflow(container).run({
                input: { updates: toUpdate.map((adjustment) => ({
                  id: levelByItem.get(adjustment.inventoryItemId)?.id,
                  inventory_item_id: adjustment.inventoryItemId,
                  location_id: adjustment.locationId,
                  stocked_quantity: adjustment.stockedQuantity,
                })) },
              })
            }
          }

          const decreasedCount = adjustments.filter(
            (adjustment) => adjustment.stockedQuantity < adjustment.previousStockedQuantity
          ).length
          if (run) {
            await service.updateErpStockSyncRuns({
              selector: { id: run.id },
              data: {
                status: "completed",
                adjustment_count: adjustments.length,
                decreased_count: decreasedCount,
                completed_at: new Date(),
              },
            })
          }
          if (!input.dry_run && decreasedCount > LARGE_DECREASE_THRESHOLD) {
            await createFeedNotification(
              container,
              "ERP 庫存大量調低",
              `本次同步有 ${decreasedCount} 個規格的庫存被調低，請確認 ERP 異動是否正確。`
            )
          }
          return { status: "completed", adjustments }
        },
        { timeout: 120 }
      )
      return new StepResponse(result)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      if (run) await service.updateErpStockSyncRuns({
        selector: { id: run.id },
        data: { status: "failed", failed_reason: reason, completed_at: new Date() },
      })
      const recent = run
        ? await service.listErpStockSyncRuns(
            {},
            { order: { started_at: "DESC" }, take: 3 }
          )
        : []
      if (run && recent.length >= 3 && recent.every((item) => item.status === "failed")) {
        await createFeedNotification(
          container,
          "ERP 庫存同步連續失敗",
          `最近 3 次同步都失敗：${reason}`
        )
      }
      logger.error(`[erp-stock-sync] ${reason}`)
      return new StepResponse({ status: "failed", adjustments: [], reason })
    }
  }
)

export const syncStockFromErpWorkflow = createWorkflow(
  "sync-stock-from-erp",
  (input: SyncStockFromErpInput) => {
    const result = syncStockFromErpStep(input)
    return new WorkflowResponse(result)
  }
)
