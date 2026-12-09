import type { IOrderModuleService } from "@medusajs/framework/types"
import { createHash } from "node:crypto"

import { updateOrderWorkflow } from "@medusajs/core-flows"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type UpdateOrderMetadataInput = {
  operation_id: string
  connection_id: string
  user_id: string
  order_id: string
  metadata: Record<string, unknown>
}

export type UpdateOrderMetadataResult = {
  operation_id: string
  status: "completed" | "failed"
  order_id: string
  metadata: Record<string, unknown>
  error?: string
}

function hashInput(orderId: string, metadata: Record<string, unknown>): string {
  return createHash("sha256")
    .update(JSON.stringify({ orderId, metadata }))
    .digest("hex")
}

/**
 * `updateOrderWorkflow` 的 metadata 欄位是整包覆蓋，不是合併——這裡先讀
 * 現有 metadata 做淺層合併再送出整包，避免呼叫端只想加一兩個 key 卻把
 * 其他既有的 metadata 洗掉。
 */
const updateOrderMetadataStep = createStep(
  "update-order-metadata",
  async (input: UpdateOrderMetadataInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)
    const orderModule = container.resolve<IOrderModuleService>(Modules.ORDER)

    const inputHash = hashInput(input.order_id, input.metadata)

    const [existingOperation] = await service.listMcpOrderOperations({
      operation_id: input.operation_id,
    })

    if (existingOperation) {
      if (existingOperation.input_hash !== inputHash) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "這個 operation_id 已經用過，且帶的內容跟上次不一樣——請換一個新的 operation_id"
        )
      }

      const resultSnapshot = existingOperation.result_snapshot as {
        metadata?: Record<string, unknown>
      } | null

      return new StepResponse<UpdateOrderMetadataResult>({
        operation_id: input.operation_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        order_id: input.order_id,
        metadata: resultSnapshot?.metadata ?? {},
        error: existingOperation.failed_reason ?? undefined,
      })
    }

    const [operation] = await service.createMcpOrderOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        operation_id: input.operation_id,
        order_id: input.order_id,
        type: "update_metadata",
        status: "pending",
        input_hash: inputHash,
        input_snapshot: { order_id: input.order_id, metadata: input.metadata },
        started_at: new Date(),
      },
    ])

    const order = await orderModule.retrieveOrder(input.order_id, {
      select: ["metadata"],
    })

    const mergedMetadata = {
      ...(order.metadata ?? {}),
      ...input.metadata,
    }

    await updateOrderWorkflow(container).run({
      input: {
        id: input.order_id,
        user_id: input.user_id,
        metadata: mergedMetadata,
      },
    })

    await service.updateMcpOrderOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        result_snapshot: { metadata: mergedMetadata },
        completed_at: new Date(),
      },
    })

    return new StepResponse<UpdateOrderMetadataResult>({
      operation_id: input.operation_id,
      status: "completed",
      order_id: input.order_id,
      metadata: mergedMetadata,
    })
  }
)

export const updateOrderMetadataWorkflow = createWorkflow(
  "update-order-metadata",
  (input: UpdateOrderMetadataInput) => {
    const result = updateOrderMetadataStep(input)
    return new WorkflowResponse(result)
  }
)
