import { getOrdersListWorkflow } from "@medusajs/core-flows"

import { fetchOrderDetail } from "./lib/order-detail"
import type { McpToolDefinition } from "./types"

/**
 * payment_status／fulfillment_status 是 getOrdersListWorkflow 在查完之後
 * 才用 getLastPaymentStatus()／getLastFulfillmentStatus() 算出來、掛回每筆
 * 訂單物件上的計算欄位（見 node_modules/@medusajs/core-flows 的
 * get-orders-list.js）——不是資料庫欄位，不能透過 variables 在資料庫層過濾。
 * 所以「未出貨／已取消／已退款」這幾個工具都是：抓一批（依真正的 DB
 * 欄位 status 縮小範圍、依建立時間排序），拿到結果後用這兩個計算欄位在
 * 記憶體裡再篩一次。這個專案目前的訂單量不大，這個做法足夠；訂單量變大
 * 之後如果覺得不夠用，要考慮的是另外建一個依 payment_status 直接查的
 * 索引欄位，不是這裡的取巧寫法本身。
 */
const LIST_SCAN_WINDOW = 200

const ORDER_LIST_FIELDS = ["id", "display_id", "email", "currency_code", "total", "created_at"]

export const orderTools: McpToolDefinition[] = [
  {
    name: "get_order",
    description: "取得單一訂單的完整摘要（含付款/出貨狀態）。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
    },
    handler: async (args, { container }) => fetchOrderDetail(container, args.order_id as string),
  },
  {
    name: "get_order_items",
    description: "取得訂單的商品明細。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
    },
    handler: async (args, { container }) => {
      const order = await fetchOrderDetail(container, args.order_id as string)
      return order.items
    },
  },
  {
    name: "get_order_payment_status",
    description: "取得訂單的付款狀態。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
    },
    handler: async (args, { container }) => {
      const order = await fetchOrderDetail(container, args.order_id as string)
      return { order_id: order.id, payment_status: order.payment_status }
    },
  },
  {
    name: "get_order_fulfillment_status",
    description: "取得訂單的出貨狀態。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
    },
    handler: async (args, { container }) => {
      const order = await fetchOrderDetail(container, args.order_id as string)
      return { order_id: order.id, fulfillment_status: order.fulfillment_status }
    },
  },
  {
    name: "get_order_customer",
    description: "取得訂單對應的顧客資訊。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { order_id: { type: "string" } },
      required: ["order_id"],
    },
    handler: async (args, { container }) => {
      const order = await fetchOrderDetail(container, args.order_id as string)
      // customer.* 是靠 fields 動態 join 進來的，OrderDetailDTO 的型別
      // 宣告裡沒有這個屬性（只有 customer_id）。
      const orderWithCustomer = order as unknown as { customer?: unknown }
      return orderWithCustomer.customer ?? { email: order.email }
    },
  },
  {
    name: "search_orders",
    description: "依 email 或訂單狀態搜尋訂單。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: {
        email: { type: "string" },
        status: { type: "string" },
        limit: { type: "number", default: 20 },
      },
    },
    handler: async (args, { container }) => {
      const variables: Record<string, unknown> = {
        order: { created_at: "DESC" },
        take: args.limit ?? 20,
      }
      if (args.email) {
        variables.email = args.email
      }
      if (args.status) {
        variables.status = args.status
      }

      const { result } = await getOrdersListWorkflow(container).run({
        input: { fields: ORDER_LIST_FIELDS, variables },
      })

      return Array.isArray(result) ? result : result.rows
    },
  },
  {
    name: "list_recent_orders",
    description: "列出最近建立的訂單。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", default: 20 } },
    },
    handler: async (args, { container }) => {
      const { result } = await getOrdersListWorkflow(container).run({
        input: {
          fields: ORDER_LIST_FIELDS,
          variables: {
            order: { created_at: "DESC" },
            take: (args.limit as number | undefined) ?? 20,
          },
        },
      })

      return Array.isArray(result) ? result : result.rows
    },
  },
  {
    name: "list_unfulfilled_orders",
    description: "列出尚未完成出貨（未出貨或部分出貨）的訂單。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", default: 20 } },
    },
    handler: async (args, { container }) => {
      const { result } = await getOrdersListWorkflow(container).run({
        input: {
          fields: ORDER_LIST_FIELDS,
          variables: { order: { created_at: "DESC" }, take: LIST_SCAN_WINDOW },
        },
      })

      const rows = (Array.isArray(result) ? result : result.rows) as unknown as Array<
        Record<string, unknown>
      >

      return rows
        .filter((order) =>
          ["not_fulfilled", "partially_fulfilled"].includes(
            order.fulfillment_status as string
          )
        )
        .slice(0, (args.limit as number) ?? 20)
    },
  },
  {
    name: "list_cancelled_orders",
    description: "列出已取消的訂單。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", default: 20 } },
    },
    handler: async (args, { container }) => {
      const { result } = await getOrdersListWorkflow(container).run({
        input: {
          fields: ORDER_LIST_FIELDS,
          variables: {
            status: "canceled",
            order: { created_at: "DESC" },
            take: (args.limit as number | undefined) ?? 20,
          },
        },
      })

      return Array.isArray(result) ? result : result.rows
    },
  },
  {
    name: "list_refunded_orders",
    description: "列出有退款紀錄的訂單。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", default: 20 } },
    },
    handler: async (args, { container }) => {
      const { result } = await getOrdersListWorkflow(container).run({
        input: {
          fields: ORDER_LIST_FIELDS,
          variables: { order: { created_at: "DESC" }, take: LIST_SCAN_WINDOW },
        },
      })

      const rows = (Array.isArray(result) ? result : result.rows) as unknown as Array<
        Record<string, unknown>
      >

      return rows
        .filter((order) =>
          ["refunded", "partially_refunded"].includes(
            order.payment_status as string
          )
        )
        .slice(0, (args.limit as number) ?? 20)
    },
  },
]
