import { HttpTypes } from "@medusajs/types"

/**
 * The backend assigns every order a `metadata.order_code` (date + random
 * suffix) for anything shown to the customer - email, confirmation page,
 * order history. Medusa's own `display_id` is a sequential counter that
 * leaks order volume and is guessable, so it stays admin-only.
 */
export const getOrderCode = (order: HttpTypes.StoreOrder) => {
  const orderCode = (order.metadata as Record<string, unknown> | null)
    ?.order_code as string | undefined

  return orderCode ?? String(order.display_id)
}
