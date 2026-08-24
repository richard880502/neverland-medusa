import { createHash } from "node:crypto"

import { createOrderFulfillmentWorkflow } from "@medusajs/core-flows"
import { MedusaError } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { fetchOrderDetail } from "../../api/mcp/tools/lib/order-detail"
import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type CreateOrderFulfillmentItemInput = {
  id: string
  quantity: number
}

export type CreateOrderFulfillmentInput = {
  operation_id: string
  connection_id: string
  user_id: string
  order_id: string
  items: CreateOrderFulfillmentItemInput[]
}

export type CreateOrderFulfillmentResult = {
  operation_id: string
  status: "completed" | "failed"
  order_id: string
  fulfillment_id?: string
  error?: string
}

function hashInput(
  orderId: string,
  items: CreateOrderFulfillmentItemInput[]
): string {
  return createHash("sha256")
    .update(JSON.stringify({ orderId, items }))
    .digest("hex")
}

type OrderWithItems = {
  status: string
  items?: Array<{ id: string; quantity: unknown; fulfilled_quantity?: unknown }>
}

/**
 * `create_fulfillment` 呼叫前先用 fetchOrderDetail 確認訂單沒有被取消、
 * 要出貨的 item id 屬於這張訂單、且數量不超過剩餘未出貨數量。如果庫存
 * 管理的商品缺 reservation（訂單不是走正常購物車結帳流程建立的），
 * createOrderFulfillmentWorkflow 本身會拋錯——這裡刻意不自動幫忙呼叫
 * createReservationsWorkflow 補建，那已經超出「建立一筆 fulfillment」
 * 這個動作本身，讓錯誤直接浮現给呼叫端比較安全。
 */
const createOrderFulfillmentStep = createStep(
  "create-order-fulfillment",
  async (input: CreateOrderFulfillmentInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const inputHash = hashInput(input.order_id, input.items)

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

      const resultSnapshot = existingOperation.result_snapshot as
        | { fulfillment_id?: string }
        | null

      return new StepResponse<CreateOrderFulfillmentResult>({
        operation_id: input.operation_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        order_id: input.order_id,
        fulfillment_id: resultSnapshot?.fulfillment_id,
        error: existingOperation.failed_reason ?? undefined,
      })
    }

    const [operation] = await service.createMcpOrderOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        operation_id: input.operation_id,
        order_id: input.order_id,
        type: "create_fulfillment",
        status: "pending",
        input_hash: inputHash,
        input_snapshot: { order_id: input.order_id, items: input.items },
        started_at: new Date(),
      },
    ])

    const order = await fetchOrderDetail(container, input.order_id)
    const orderWithItems = order as unknown as OrderWithItems

    const errors: string[] = []

    if (orderWithItems.status === "canceled") {
      errors.push("這張訂單已經取消，不能建立 fulfillment")
    }

    const itemsById = new Map(
      (orderWithItems.items ?? []).map((item) => [item.id, item])
    )

    for (const requested of input.items) {
      const orderItem = itemsById.get(requested.id)

      if (!orderItem) {
        errors.push(`item id「${requested.id}」不屬於這張訂單`)
        continue
      }

      const totalQuantity = Number(orderItem.quantity)
      const fulfilledQuantity = Number(orderItem.fulfilled_quantity ?? 0)
      const remaining = totalQuantity - fulfilledQuantity

      if (requested.quantity > remaining) {
        errors.push(
          `item id「${requested.id}」要求出貨 ${requested.quantity} 件，超過剩餘未出貨的 ${remaining} 件`
        )
      }
    }

    if (errors.length) {
      const errorMessage = errors.join("；")
      await service.updateMcpOrderOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_reason: errorMessage,
          completed_at: new Date(),
        },
      })
      return new StepResponse<CreateOrderFulfillmentResult>({
        operation_id: input.operation_id,
        status: "failed",
        order_id: input.order_id,
        error: errorMessage,
      })
    }

    const { result: fulfillment } = await createOrderFulfillmentWorkflow(
      container
    ).run({
      input: {
        order_id: input.order_id,
        items: input.items,
        created_by: input.user_id,
      },
    })

    const fulfillmentId = (fulfillment as unknown as { id: string }).id

    await service.updateMcpOrderOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        result_snapshot: { fulfillment_id: fulfillmentId },
        completed_at: new Date(),
      },
    })

    return new StepResponse<CreateOrderFulfillmentResult>({
      operation_id: input.operation_id,
      status: "completed",
      order_id: input.order_id,
      fulfillment_id: fulfillmentId,
    })
  }
)

export const createOrderFulfillmentMcpWorkflow = createWorkflow(
  "create-order-fulfillment-mcp",
  (input: CreateOrderFulfillmentInput) => {
    const result = createOrderFulfillmentStep(input)
    return new WorkflowResponse(result)
  }
)
