import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"

import { BANK_TRANSFER_PROVIDER_ID } from "./constants"

/**
 * 這筆訂單是不是用銀行轉帳（pp_bank-transfer_bank-transfer）結的帳。沿用 order-placed.ts 的
 * 作法：order_payment_collection -> payment session 依 provider_id 過濾
 * （避開 query.graph 對 order 計算欄位的地雷）。
 */
export async function isBankTransferOrder(
  container: Pick<MedusaContainer, "resolve">,
  orderId: string
): Promise<boolean> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const paymentModule = container.resolve(Modules.PAYMENT)

  const { data } = await query.graph({
    entity: "order_payment_collection",
    fields: ["payment_collection_id"],
    filters: { order_id: orderId },
  })

  const paymentCollectionId = data[0]?.payment_collection_id

  if (!paymentCollectionId) {
    return false
  }

  const sessions = await paymentModule.listPaymentSessions({
    payment_collection_id: paymentCollectionId,
    provider_id: BANK_TRANSFER_PROVIDER_ID,
  })

  return sessions.length > 0
}
