import { HttpTypes } from "@medusajs/types"

/**
 * The backend assigns every order a `metadata.order_code` (date + random
 * suffix) for anything shown to the customer - email, confirmation page,
 * order history. Medusa's own `display_id` is a sequential counter that
 * leaks order volume and is guessable, so it stays admin-only.
 */
const readOrderCode = (order: HttpTypes.StoreOrder) =>
  (order.metadata as Record<string, unknown> | null)?.order_code as
    | string
    | undefined

export const getOrderCode = (order: HttpTypes.StoreOrder) =>
  readOrderCode(order) ?? String(order.display_id)

/**
 * 送給 GA4、Google Ads、Meta 的交易編號：用客人和店家看得到的 NL 編號，報表才對得上訂單。
 * 編號由背景程式補上，萬一還沒好就用內部編號；不能退回 display_id（流水號會洩漏訂單量）。
 */
export const getTransactionId = (order: HttpTypes.StoreOrder) =>
  readOrderCode(order) ?? order.id
