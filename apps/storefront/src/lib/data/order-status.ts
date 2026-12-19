"use server"

import { sdk } from "@lib/config"

import { getAuthHeaders } from "./cookies"
import type { OrderLookupResult } from "./order-lookup"

/** 訂單 id → 狀態 */
export type OrderStatusMap = Record<string, OrderLookupResult>

/**
 * 登入會員自己訂單的狀態（進度、付款、取貨門市、物流編號），一次查多筆。
 *
 * 不快取：物流通知隨時會改狀態，快取住客人就會看到舊的進度。
 * 查不到（沒登入、後端出錯）時回空物件，頁面照常顯示訂單的其他內容。
 */
export async function listMyOrderStatuses(
  orderIds: string[]
): Promise<OrderStatusMap> {
  if (orderIds.length === 0) {
    return {}
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  try {
    const { statuses } = await sdk.client.fetch<{ statuses: OrderStatusMap }>(
      "/store/customers/me/order-statuses",
      {
        method: "POST",
        body: { order_ids: orderIds },
        headers,
        cache: "no-store",
      }
    )

    return statuses ?? {}
  } catch {
    return {}
  }
}
