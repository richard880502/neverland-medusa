/**
 * 綠界貨態走到某個階段時，Medusa 訂單的出貨紀錄還差哪幾步（純函式，方便測試）。
 * 實際去補的是 workflows/ecpay-logistics/sync-order-fulfillment.ts。
 *
 * 只補「還沒做的」：店家已經手動建立出貨或標記寄出的部分一律不動，所以手動和
 * 自動可以混著用。
 */

import { hasLeftSeller } from "./status-semantics"
import type { LogisticsSemanticStage } from "./status-semantics"

export type OrderForAlignment = {
  status: string
  items: Array<{ id: string; quantity: number; fulfilled_quantity: number }>
  fulfillments: Array<{
    id: string
    shipped_at: string | Date | null
    delivered_at: string | Date | null
    canceled_at: string | Date | null
    items: Array<{ line_item_id: string | null; quantity: number }>
  }>
}

export type ItemQuantity = { id: string; quantity: number }

/** 這個階段代表 Medusa 那邊應該做到哪裡 */
export function alignmentTarget(stage: LogisticsSemanticStage | null): {
  ship: boolean
  deliver: boolean
} {
  return { ship: hasLeftSeller(stage), deliver: stage === "picked_up" }
}

/** 還沒建立出貨的商品與數量 */
export function itemsLeftToFulfill(order: OrderForAlignment): ItemQuantity[] {
  return order.items
    .map((item) => ({
      id: item.id,
      quantity: item.quantity - item.fulfilled_quantity,
    }))
    .filter((item) => item.quantity > 0)
}

const activeFulfillments = (order: OrderForAlignment) =>
  order.fulfillments.filter((fulfillment) => !fulfillment.canceled_at)

/**
 * 已建立、還沒標記寄出的出貨，連同裡面的商品。店家直接標記「已送達」的出貨
 * 沒有寄出時間，但已經走完了，不再補標寄出。
 */
export function fulfillmentsToShip(
  order: OrderForAlignment
): Array<{ id: string; items: ItemQuantity[] }> {
  return activeFulfillments(order)
    .filter((fulfillment) => !fulfillment.shipped_at && !fulfillment.delivered_at)
    .map((fulfillment) => ({
      id: fulfillment.id,
      items: fulfillment.items
        .filter((item) => item.line_item_id && item.quantity > 0)
        .map((item) => ({
          id: item.line_item_id as string,
          quantity: item.quantity,
        })),
    }))
}

/** 已寄出、還沒標記送達的出貨 */
export function fulfillmentsToDeliver(order: OrderForAlignment): string[] {
  return activeFulfillments(order)
    .filter((fulfillment) => fulfillment.shipped_at && !fulfillment.delivered_at)
    .map((fulfillment) => fulfillment.id)
}
