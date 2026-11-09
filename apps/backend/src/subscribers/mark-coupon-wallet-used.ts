import type { RemoteQueryFunction } from "@medusajs/framework/types"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { markCouponWalletUsedWorkflow } from "../workflows/mark-coupon-wallet-used"

/**
 * 訂單成立時，把這個顧客優惠券錢包裡對應的代碼標記成已使用。
 *
 * 故意獨立成一個新檔案，不是加進既有的 order-placed.ts——那個檔案的
 * 職責已經很明確是「依付款狀態分流寄信」，這裡要做的事跟付款狀態、寄信
 * 完全無關，硬塞進去只會混淆一個本來寫得很清楚的既有邏輯。Medusa 本來就
 * 允許同一個事件掛多個 subscriber，不需要合併。
 *
 * `order.promotions`（`.code`）是 `@medusajs/link-modules` 的
 * OrderPromotion link 提供的關聯欄位，查證過可以直接在 entity:"order" 的
 * query.graph() 查到，這個專案目前沒有其他地方查過這個關聯。
 */
export default async function markCouponWalletUsedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

  const { data: orders } = await query.graph({
    entity: "order",
    fields: ["id", "customer_id", "promotions.code"],
    filters: { id: data.id },
  })

  const order = orders[0]
  const codes = (order?.promotions ?? [])
    .map((promotion) => promotion?.code)
    .filter((code): code is string => typeof code === "string" && code !== "")

  if (!order?.customer_id || codes.length === 0) {
    return
  }

  await markCouponWalletUsedWorkflow(container).run({
    input: { customerId: order.customer_id, codes, orderId: order.id },
  })
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
