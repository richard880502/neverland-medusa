import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { fillGuestCustomerNameWorkflow } from "../workflows/customers/fill-guest-customer-name"

/**
 * 訪客訂單成立後，把收件人姓名補進顧客資料（規則見
 * workflows/customers/lib/guest-customer-name.ts）。
 *
 * 獨立成一個 subscriber，不併進 order-placed.ts：補不成只是後台列表少一個名字，
 * 不能拖累訂單確認信和通知。
 */
export default async function orderPlacedCustomerNameHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    await fillGuestCustomerNameWorkflow(container).run({
      input: { orderId: data.id },
    })
  } catch (error) {
    // 不記姓名或 Email，只留訂單編號供追查
    logger.warn(
      `[guest-customer-name] 補訪客姓名失敗，後台列表會繼續顯示 Email：order=${data.id}｜錯誤=${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
