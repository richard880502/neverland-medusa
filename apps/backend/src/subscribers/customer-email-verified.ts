import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { reattachGuestOrdersWorkflow } from "../workflows/reattach-guest-orders"

/**
 * `customer.email_verified` 是這個專案自己 emit 的事件（不是 Medusa 內建
 * 事件），見 workflows/steps/confirm-customer-email-verification.ts 的
 * 說明——Email 驗證通過的當下觸發，實際的訪客訂單過戶邏輯（見
 * workflows/steps/reattach-guest-orders.ts）在這裡以非同步方式執行，
 * 不會拖慢「確認驗證信」那支 API 的回應。
 */
export default async function customerEmailVerifiedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ customerId: string; email: string }>) {
  await reattachGuestOrdersWorkflow(container).run({
    input: { customerId: data.customerId, email: data.email },
  })
}

export const config: SubscriberConfig = {
  event: "customer.email_verified",
}
