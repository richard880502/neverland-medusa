import { createHash } from "node:crypto"

import { refundPaymentWorkflow } from "@medusajs/core-flows"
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

export type CreateRefundInput = {
  operation_id: string
  connection_id: string
  user_id: string
  order_id: string
  amount?: number
  note?: string
  confirm: boolean
}

export type CreateRefundResult = {
  operation_id: string
  status: "completed" | "failed"
  order_id: string
  error?: string
}

function hashInput(orderId: string, amount: number | undefined): string {
  return createHash("sha256")
    .update(JSON.stringify({ orderId, amount }))
    .digest("hex")
}

type OrderWithPayments = {
  payment_collections?: Array<{
    payments?: Array<{
      id: string
      captured_at: string | Date | null
      canceled_at: string | Date | null
    }>
  }>
}

/**
 * `create_refund` 用 `refundPaymentWorkflow`（單筆付款），不是
 * `refundCapturedPaymentsWorkflow`（訂單層級退全部）——後者跟開店內購物金
 * 的 `createOrderRefundCreditLinesWorkflow` 都沒有從 `@medusajs/core-flows`
 * 的公開匯出介面 export 出來，只能用不受支援的深層路徑 import，不採用。
 * 工具入參是 order_id（跟其他訂單工具一致），這裡用 fetchOrderDetail 解析
 * 出實際的 payment_id——如果這張訂單有多筆已請款的付款，這一輪刻意不猜，
 * 直接回錯誤請使用者/Agent確認退款情境，避免退錯付款。
 *
 * 退款金額是否超過可退範圍，交給 refundPaymentWorkflow 自己內建的
 * validateRefundPaymentExceedsCapturedAmountStep 把關，這裡不重複驗證。
 *
 * `confirm` 必須是 true 才會執行——跟 cancel-order.ts 同一個理由。
 */
const createRefundStep = createStep(
  "create-refund",
  async (input: CreateRefundInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    if (!input.confirm) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "退款需要帶 confirm:true，這是刻意設計的二次確認機制"
      )
    }

    const inputHash = hashInput(input.order_id, input.amount)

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

      return new StepResponse<CreateRefundResult>({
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
        type: "create_refund",
        status: "pending",
        input_hash: inputHash,
        input_snapshot: { order_id: input.order_id, amount: input.amount ?? null },
        started_at: new Date(),
      },
    ])

    const order = await fetchOrderDetail(container, input.order_id)
    const orderWithPayments = order as unknown as OrderWithPayments

    const capturablePayments = (orderWithPayments.payment_collections ?? [])
      .flatMap((collection) => collection.payments ?? [])
      .filter((payment) => payment.captured_at && !payment.canceled_at)

    if (!capturablePayments.length) {
      const errorMessage = "這張訂單沒有任何已請款、可退款的付款"
      await service.updateMcpOrderOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_reason: errorMessage,
          completed_at: new Date(),
        },
      })
      return new StepResponse<CreateRefundResult>({
        operation_id: input.operation_id,
        status: "failed",
        order_id: input.order_id,
        error: errorMessage,
      })
    }

    if (capturablePayments.length > 1) {
      const errorMessage =
        "這張訂單有多筆已請款的付款，這個工具目前只支援單筆付款退款，" +
        "無法自動判斷要退哪一筆"
      await service.updateMcpOrderOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_reason: errorMessage,
          completed_at: new Date(),
        },
      })
      return new StepResponse<CreateRefundResult>({
        operation_id: input.operation_id,
        status: "failed",
        order_id: input.order_id,
        error: errorMessage,
      })
    }

    const [payment] = capturablePayments

    await refundPaymentWorkflow(container).run({
      input: {
        payment_id: payment.id,
        amount: input.amount,
        note: input.note,
        created_by: input.user_id,
      },
    })

    await service.updateMcpOrderOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        result_snapshot: { order_id: input.order_id, payment_id: payment.id },
        completed_at: new Date(),
      },
    })

    return new StepResponse<CreateRefundResult>({
      operation_id: input.operation_id,
      status: "completed",
      order_id: input.order_id,
    })
  }
)

export const createRefundWorkflow = createWorkflow(
  "create-refund",
  (input: CreateRefundInput) => {
    const result = createRefundStep(input)
    return new WorkflowResponse(result)
  }
)
