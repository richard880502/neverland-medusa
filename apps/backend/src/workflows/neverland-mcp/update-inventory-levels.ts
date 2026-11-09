import { createHash } from "node:crypto"

import {
  createInventoryLevelsWorkflow,
  updateInventoryLevelsWorkflow,
} from "@medusajs/core-flows"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type {
  IInventoryService,
  InventoryLevelDTO,
} from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import { toJsonArray } from "../../modules/neverland-mcp/lib/json-array"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type UpdateInventoryLevelsUpdateInput = {
  inventory_item_id: string
  location_id: string
  stocked_quantity: number
}

export type UpdateInventoryLevelsInput = {
  batch_id: string
  connection_id: string
  user_id: string
  updates: UpdateInventoryLevelsUpdateInput[]
}

export type UpdateInventoryLevelsResult = {
  batch_id: string
  status: "completed" | "failed"
  update_count: number
  failed_items: Array<{
    inventory_item_id: string
    location_id: string
    errors: string[]
  }>
}

function hashInput(updates: UpdateInventoryLevelsUpdateInput[]): string {
  return createHash("sha256").update(JSON.stringify(updates)).digest("hex")
}

/**
 * `update_inventory_levels` 只做「設定絕對庫存數量」，不支援相對增減——
 * Medusa 唯一的相對調整 step（adjustInventoryLevelsStep）沒有從
 * @medusajs/core-flows 的公開匯出介面 export 出來，真正的 admin route
 * 用的也是這個絕對值版本。沒有現有 level 的組合先用
 * createInventoryLevelsWorkflow 建立，已經有的才用
 * updateInventoryLevelsWorkflow。
 */
const updateInventoryLevelsStep = createStep(
  "update-inventory-levels",
  async (input: UpdateInventoryLevelsInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)
    const inventoryModule = container.resolve<IInventoryService>(
      Modules.INVENTORY
    )

    const inputHash = hashInput(input.updates)

    const [existingOperation] = await service.listMcpBatchOperations({
      batch_id: input.batch_id,
    })

    if (existingOperation) {
      if (existingOperation.input_hash !== inputHash) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "這個 batch_id 已經用過，且帶的內容跟上次不一樣——請換一個新的 batch_id"
        )
      }

      return new StepResponse<UpdateInventoryLevelsResult>({
        batch_id: input.batch_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        update_count: existingOperation.update_count,
        failed_items: [],
      })
    }

    const [operation] = await service.createMcpBatchOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        batch_id: input.batch_id,
        type: "product_inventory_update",
        status: "committing",
        input_hash: inputHash,
        started_at: new Date(),
      },
    ])

    const failedItems: Array<{
      inventory_item_id: string
      location_id: string
      errors: string[]
    }> = []

    for (const update of input.updates) {
      const errors: string[] = []

      if (!Number.isFinite(update.stocked_quantity) || update.stocked_quantity < 0) {
        errors.push(`庫存數量不合法：${update.stocked_quantity}`)
      }

      if (errors.length) {
        failedItems.push({
          inventory_item_id: update.inventory_item_id,
          location_id: update.location_id,
          errors,
        })
      }
    }

    if (failedItems.length) {
      await service.updateMcpBatchOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_count: failedItems.length,
          failed_items: toJsonArray(failedItems),
          completed_at: new Date(),
        },
      })

      return new StepResponse<UpdateInventoryLevelsResult>({
        batch_id: input.batch_id,
        status: "failed",
        update_count: 0,
        failed_items: failedItems,
      })
    }

    const existingLevels = await inventoryModule.listInventoryLevels({
      inventory_item_id: input.updates.map((u) => u.inventory_item_id),
      location_id: input.updates.map((u) => u.location_id),
    })

    const existingLevelKey = (inventoryItemId: string, locationId: string) =>
      `${inventoryItemId}:${locationId}`
    const existingLevelsByKey = new Map<string, InventoryLevelDTO>(
      existingLevels.map((level) => [
        existingLevelKey(level.inventory_item_id, level.location_id),
        level,
      ])
    )

    const toCreate = input.updates.filter(
      (update) =>
        !existingLevelsByKey.has(
          existingLevelKey(update.inventory_item_id, update.location_id)
        )
    )
    const toUpdate = input.updates.filter((update) =>
      existingLevelsByKey.has(
        existingLevelKey(update.inventory_item_id, update.location_id)
      )
    )

    if (toCreate.length) {
      await createInventoryLevelsWorkflow(container).run({
        input: {
          inventory_levels: toCreate.map((update) => ({
            inventory_item_id: update.inventory_item_id,
            location_id: update.location_id,
            stocked_quantity: update.stocked_quantity,
          })),
        },
      })
    }

    if (toUpdate.length) {
      await updateInventoryLevelsWorkflow(container).run({
        input: {
          updates: toUpdate.map((update) => {
            const level = existingLevelsByKey.get(
              existingLevelKey(update.inventory_item_id, update.location_id)
            )
            return {
              id: level?.id,
              inventory_item_id: update.inventory_item_id,
              location_id: update.location_id,
              stocked_quantity: update.stocked_quantity,
            }
          }),
        },
      })
    }

    await service.updateMcpBatchOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        update_count: input.updates.length,
        completed_at: new Date(),
      },
    })

    return new StepResponse<UpdateInventoryLevelsResult>({
      batch_id: input.batch_id,
      status: "completed",
      update_count: input.updates.length,
      failed_items: [],
    })
  }
)

export const updateInventoryLevelsMcpWorkflow = createWorkflow(
  "update-inventory-levels-mcp",
  (input: UpdateInventoryLevelsInput) => {
    const result = updateInventoryLevelsStep(input)
    return new WorkflowResponse(result)
  }
)
