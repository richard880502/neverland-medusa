import { createHash } from "node:crypto"

import { createOrderShipmentWorkflow } from "@medusajs/core-flows"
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

export type CreateOrderShipmentItemInput = {
  id: string
  quantity: number
}

export type CreateOrderShipmentInput = {
  operation_id: string
  connection_id: string
  user_id: string
  order_id: string
  fulfillment_id: string
  items: CreateOrderShipmentItemInput[]
}

export type CreateOrderShipmentResult = {
  operation_id: string
  status: "completed" | "failed"
  order_id: string
  error?: string
}

function hashInput(
  orderId: string,
  fulfillmentId: string,
  items: CreateOrderShipmentItemInput[]
): string {
  return createHash("sha256")
    .update(JSON.stringify({ orderId, fulfillmentId, items }))
    .digest("hex")
}

type OrderWithFulfillments = {
  status: string
  fulfillments?: Array<{
    id: string
    shipped_at: string | Date | null
    canceled_at: string | Date | null
  }>
}

/**
 * `create_shipment`（標記出貨）呼叫前用 fetchOrderDetail 確認
 * fulfillment_id 屬於這張訂單、且還沒出貨/沒被取消。
 */
const createOrderShipmentStep = createStep(
  "create-order-shipment",
  async (input: CreateOrderShipmentInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const inputHash = hashInput(
      input.order_id,
      input.fulfillment_id,
      input.items
    )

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

      return new StepResponse<CreateOrderShipmentResult>({
        operation_id: input.operation_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        order_id: input.order_id,
        error: existingOperation.failed_reason ?? undefined,
      })
    }

    const [operation] = await service.createMcpOrderOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        operation_id: input.operation_id,
        order_id: input.order_id,
        type: "create_shipment",
        status: "pending",
        input_hash: inputHash,
        input_snapshot: {
          order_id: input.order_id,
          fulfillment_id: input.fulfillment_id,
          items: input.items,
        },
        started_at: new Date(),
      },
    ])

    const order = await fetchOrderDetail(container, input.order_id)
    const orderWithFulfillments = order as unknown as OrderWithFulfillments

    const fulfillment = (orderWithFulfillments.fulfillments ?? []).find(
      (f) => f.id === input.fulfillment_id
    )

    let errorMessage: string | null = null

    if (orderWithFulfillments.status === "canceled") {
      errorMessage = "這張訂單已經取消，不能標記出貨"
    } else if (!fulfillment) {
      errorMessage = `fulfillment id「${input.fulfillment_id}」不屬於這張訂單`
    } else if (fulfillment.canceled_at) {
      errorMessage = "這筆 fulfillment 已經被取消，不能標記出貨"
    } else if (fulfillment.shipped_at) {
      errorMessage = "這筆 fulfillment 已經標記過出貨"
    }

    if (errorMessage) {
      await service.updateMcpOrderOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_reason: errorMessage,
          completed_at: new Date(),
        },
      })
      return new StepResponse<CreateOrderShipmentResult>({
        operation_id: input.operation_id,
        status: "failed",
        order_id: input.order_id,
        error: errorMessage,
      })
    }

    await createOrderShipmentWorkflow(container).run({
      input: {
        order_id: input.order_id,
        fulfillment_id: input.fulfillment_id,
        items: input.items,
        created_by: input.user_id,
      },
    })

    await service.updateMcpOrderOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        result_snapshot: { fulfillment_id: input.fulfillment_id },
        completed_at: new Date(),
      },
    })

    return new StepResponse<CreateOrderShipmentResult>({
      operation_id: input.operation_id,
      status: "completed",
      order_id: input.order_id,
    })
  }
)

export const createOrderShipmentMcpWorkflow = createWorkflow(
  "create-order-shipment-mcp",
  (input: CreateOrderShipmentInput) => {
    const result = createOrderShipmentStep(input)
    return new WorkflowResponse(result)
  }
)
