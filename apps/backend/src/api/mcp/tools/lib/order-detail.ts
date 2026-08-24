import { getOrderDetailWorkflow } from "@medusajs/core-flows"
import type { MedusaContainer } from "@medusajs/framework/types"

/**
 * payment_status／fulfillment_status 是 getOrderDetailWorkflow 在查完之後
 * 才用 getLastPaymentStatus()／getLastFulfillmentStatus() 算出來、掛回
 * 訂單物件上的計算欄位——不是資料庫欄位，直接用 query.graph() 點名這兩個
 * 欄位會靜默回傳 undefined（見 src/modules/ecpay-payment/lib/order-lookup.ts
 * 的真實踩坑紀錄）。所有需要讀訂單狀態的地方（唯讀查詢工具、Phase 4 的
 * 訂單寫入工具）都要共用這個已經驗證過正確的路徑，不要自己另外拼一份
 * query.graph() 欄位清單。
 *
 * items.* 一定要整個要，不能拆開成 items.quantity／items.product_title
 * 這種個別欄位——quantity 跟 product_title/unit_price 分別活在
 * OrderItem／OrderLineItem 兩張不同的底層表，拆開點名在同一次
 * entity:"order" 查詢裡會悄悄回傳錯誤資料（見
 * src/workflows/ecpay/get-order-by-merchant-trade-no.ts 的說明）。
 */
export const ORDER_DETAIL_FIELDS = [
  "id",
  "display_id",
  "metadata",
  "status",
  "email",
  "currency_code",
  "total",
  "created_at",
  "items.*",
  "customer.*",
  "payment_collections.status",
  "payment_collections.amount",
  "payment_collections.captured_amount",
  "payment_collections.refunded_amount",
  "payment_collections.payments.id",
  "payment_collections.payments.amount",
  "payment_collections.payments.captured_at",
  "payment_collections.payments.canceled_at",
  "fulfillments.id",
  "fulfillments.packed_at",
  "fulfillments.shipped_at",
  "fulfillments.delivered_at",
  "fulfillments.canceled_at",
]

export async function fetchOrderDetail(
  container: MedusaContainer,
  orderId: string
) {
  const { result } = await getOrderDetailWorkflow(container).run({
    input: { order_id: orderId, fields: ORDER_DETAIL_FIELDS },
  })
  return result
}
