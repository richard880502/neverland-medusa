import { generateOperationId } from "../../../modules/neverland-mcp/lib/tokens"
import { cancelOrderMcpWorkflow } from "../../../workflows/neverland-mcp/cancel-order"
import { createOrderFulfillmentMcpWorkflow } from "../../../workflows/neverland-mcp/create-order-fulfillment"
import { createOrderShipmentMcpWorkflow } from "../../../workflows/neverland-mcp/create-order-shipment"
import { createRefundWorkflow } from "../../../workflows/neverland-mcp/create-refund"
import { updateOrderMetadataWorkflow } from "../../../workflows/neverland-mcp/update-order-metadata"
import type { McpToolDefinition } from "./types"

export const orderWriteTools: McpToolDefinition[] = [
  {
    name: "update_order_metadata",
    description:
      "更新訂單的 metadata（自由格式的 key-value）。是跟現有 metadata" +
      "淺層合併，不是整包覆蓋——只需要傳想要新增/修改的 key。",
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        metadata: { type: "object" },
        operation_id: { type: "string" },
      },
      required: ["order_id", "metadata"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await updateOrderMetadataWorkflow(container).run({
        input: {
          order_id: args.order_id as string,
          metadata: args.metadata as Record<string, unknown>,
          operation_id: (args.operation_id as string) ?? generateOperationId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "create_fulfillment",
    description:
      "為訂單的部分或全部商品建立一筆 fulfillment（出貨準備）。如果訂單" +
      "沒有走正常購物車結帳流程、商品缺庫存 reservation，會直接回錯誤，" +
      "不會自動補建 reservation。",
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              quantity: { type: "number" },
            },
            required: ["id", "quantity"],
          },
        },
        operation_id: { type: "string" },
      },
      required: ["order_id", "items"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await createOrderFulfillmentMcpWorkflow(container).run({
        input: {
          order_id: args.order_id as string,
          items: args.items as never,
          operation_id: (args.operation_id as string) ?? generateOperationId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "create_shipment",
    description: "把訂單的一筆 fulfillment 標記為已出貨。",
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        fulfillment_id: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              quantity: { type: "number" },
            },
            required: ["id", "quantity"],
          },
        },
        operation_id: { type: "string" },
      },
      required: ["order_id", "fulfillment_id", "items"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await createOrderShipmentMcpWorkflow(container).run({
        input: {
          order_id: args.order_id as string,
          fulfillment_id: args.fulfillment_id as string,
          items: args.items as never,
          operation_id: (args.operation_id as string) ?? generateOperationId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "cancel_order",
    description:
      "取消一張訂單。只有在沒有 fulfillment、或全部 fulfillment 已取消時" +
      "才能取消，且會連帶自動取消未請款的付款、退款已請款的付款——不是" +
      "單純的狀態切換。務必先確認使用者真的要取消，再帶 confirm:true 呼叫" +
      "（沒有 confirm:true 會被拒絕，這是刻意的二次確認機制）。",
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        confirm: { type: "boolean", const: true },
        operation_id: { type: "string" },
      },
      required: ["order_id", "confirm"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await cancelOrderMcpWorkflow(container).run({
        input: {
          order_id: args.order_id as string,
          confirm: args.confirm === true,
          operation_id: (args.operation_id as string) ?? generateOperationId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "create_refund",
    description:
      "對一張訂單已請款的付款退款（真的退款，不是開店內購物金）。如果" +
      "這張訂單有多筆已請款的付款，這個工具會拒絕執行，因為無法自動判斷" +
      "要退哪一筆。省略 amount 代表全額退款。務必先確認使用者真的要退款，" +
      "再帶 confirm:true 呼叫（沒有 confirm:true 會被拒絕，這是刻意的" +
      "二次確認機制）。",
    annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: true },
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        amount: { type: "number" },
        note: { type: "string" },
        confirm: { type: "boolean", const: true },
        operation_id: { type: "string" },
      },
      required: ["order_id", "confirm"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await createRefundWorkflow(container).run({
        input: {
          order_id: args.order_id as string,
          amount: args.amount as number | undefined,
          note: args.note as string | undefined,
          confirm: args.confirm === true,
          operation_id: (args.operation_id as string) ?? generateOperationId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
]
