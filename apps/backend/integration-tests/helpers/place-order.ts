import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  completeCart,
  createCart,
  PROVIDERS,
  selectPayment,
  waitFor,
  type Headers,
  type StoreFixture,
} from "./store"

/** 資料庫裡的所有訂單。「沒有成立訂單」要看這裡，不能只看 HTTP 回應。 */
export async function listOrders(container: MedusaContainer): Promise<any[]> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: [
        "id",
        "status",
        "total",
        "metadata",
        "payment_collections.amount",
        "payment_collections.payments.captures.amount",
      ],
    })

  return data
}

/** 下一張銀行轉帳訂單，並等到訂閱者寫入訂單編號。 */
export async function placeBankTransferOrder(
  api: any,
  container: MedusaContainer,
  fixture: StoreFixture,
  options: { headers?: Headers; email?: string } = {}
): Promise<{ id: string; orderCode: string }> {
  const cart = await createCart(api, fixture, {
    ...options,
    shippingOptionId: fixture.shippingOptionIds.mainland,
  })
  await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer, {
    headers: options.headers,
  })
  const { data } = await completeCart(api, fixture, cart.id, options.headers)
  const id: string = data.order.id

  const order = await waitFor(
    async () => (await listOrders(container)).find((row) => row.id === id),
    (row) => !!row?.metadata?.order_code
  )

  return { id, orderCode: order.metadata.order_code }
}
