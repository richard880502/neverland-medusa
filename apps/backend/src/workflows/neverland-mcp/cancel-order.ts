import { createHash } from "node:crypto"

import { cancelOrderWorkflow } from "@medusajs/core-flows"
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

export type CancelOrderInput = {
  operation_id: string
  connection_id: string
  user_id: string
  order_id: string
  confirm: boolean
}

export type CancelOrderResult = {
  operation_id: string
  status: "completed" | "failed"
  order_id: string
  error?: string
}

function hashInput(orderId: string): string {
  return createHash("sha256").update(orderId).digest("hex")
}

/**
 * `cancel_order` 會連帶退款：訂單只有在沒有 fulfillment、或全部 fulfillment
 * 已取消時才能取消，內部會自動取消未請款的付款、退款已請款的付款——不是
 * 單純的狀態切換。這裡先用 fetchOrderDetail（跟唯讀工具共用同一份已驗證
 * 過正確的查詢欄位，不自己另外拼 query.graph()）確認可取消的前提，再呼叫
 * 官方 cancelOrderWorkflow，讓 MCP client 收到清楚的預檢錯誤，而不是原始
 * Medusa 例外訊息。
 *
 * `confirm` 必須是 true 才會執行——這是伺服器端唯一能強制的二次確認機制
 * （MCP client 自己的確認 UI 這個 codebase 管不到，但至少工具呼叫的結構化
 * 參數裡要有一個明確的「我真的要做」旗標）。
 */
const cancelOrderStep = createStep(
  "cancel-order",
  async (input: CancelOrderInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    if (!input.confirm) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "取消訂單需要帶 confirm:true，這是刻意設計的二次確認機制"
      )
    }

    const inputHash = hashInput(input.order_id)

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

      return new StepResponse<CancelOrderResult>({
        operation_id: input.operation_id,
        status: existingOperation.status === "completed" ? "completed" : "failed",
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
        type: "cancel_order",
        status: "pending",
        input_hash: inputHash,
        input_snapshot: { order_id: input.order_id },
        started_at: new Date(),
      },
    ])

    const order = await fetchOrderDetail(container, input.order_id)

    if (order.status === "canceled") {
      const errorMessage = "這張訂單已經是取消狀態"
      await service.updateMcpOrderOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_reason: errorMessage,
          completed_at: new Date(),
        },
      })
      return new StepResponse<CancelOrderResult>({
        operation_id: input.operation_id,
        status: "failed",
        order_id: input.order_id,
        error: errorMessage,
      })
    }

    const fulfillments = (order as unknown as {
      fulfillments?: Array<{ canceled_at: string | Date | null }>
    }).fulfillments ?? []
    const hasUncanceledFulfillment = fulfillments.some(
      (fulfillment) => !fulfillment.canceled_at
    )

    if (hasUncanceledFulfillment) {
      const errorMessage =
        "這張訂單還有未取消的 fulfillment，Medusa 只允許在沒有 fulfillment" +
        "或全部 fulfillment 已取消時取消訂單"
      await service.updateMcpOrderOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_reason: errorMessage,
          completed_at: new Date(),
        },
      })
      return new StepResponse<CancelOrderResult>({
        operation_id: input.operation_id,
        status: "failed",
        order_id: input.order_id,
        error: errorMessage,
      })
    }

    await cancelOrderWorkflow(container).run({
      input: {
        order_id: input.order_id,
        canceled_by: input.user_id,
      },
    })

    await service.updateMcpOrderOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        result_snapshot: { order_id: input.order_id, canceled: true },
        completed_at: new Date(),
      },
    })

    return new StepResponse<CancelOrderResult>({
      operation_id: input.operation_id,
      status: "completed",
      order_id: input.order_id,
    })
  }
)

export const cancelOrderMcpWorkflow = createWorkflow(
  "cancel-order-mcp",
  (input: CancelOrderInput) => {
    const result = cancelOrderStep(input)
    return new WorkflowResponse(result)
  }
)
