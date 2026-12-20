/**
 * 登入會員查自己訂單的狀態，供會員頁的訂單列表、訂單詳情、帳號總覽使用。
 *
 * 只回傳屬於這位會員的訂單。別人的訂單、不存在的訂單不會出現在結果裡，
 * 也不另外回錯誤，呼叫端分不出是哪一種。
 *
 * 狀態怎麼算見 lib/order-status-view.ts，這裡只決定「誰可以看哪幾筆」。
 */

import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import {
  loadOrderStatusResults,
  type OrderStatusResult,
} from "./lib/order-status-view"

/** 一次最多查幾筆，多的忽略（會員頁一頁最多 10 筆） */
export const MAX_ORDER_STATUS_IDS = 50

export type ListCustomerOrderStatusesInput = {
  customerId: string
  /** 前台傳來的 order_ids，還沒檢查過格式 */
  orderIds: unknown
}

/** 訂單 id → 狀態 */
export type CustomerOrderStatuses = Record<string, OrderStatusResult>

/** 把前台傳來的 order_ids 整理成不重複的字串陣列；格式不對就是空陣列 */
export function sanitizeOrderIds(input: unknown): string[] {
  if (!Array.isArray(input)) {
    return []
  }

  const ids = input
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter((value) => value !== "")

  return [...new Set(ids)].slice(0, MAX_ORDER_STATUS_IDS)
}

export const listCustomerOrderStatusesStep = createStep(
  "list-customer-order-statuses",
  async (input: ListCustomerOrderStatusesInput, { container }) => {
    const statuses: CustomerOrderStatuses = {}
    const orderIds = sanitizeOrderIds(input.orderIds)

    if (!input.customerId || orderIds.length === 0) {
      return new StepResponse<CustomerOrderStatuses>(statuses)
    }

    // customer_id 一起當條件查，不是這位會員的訂單根本查不出來
    const loaded = await loadOrderStatusResults(container, {
      id: orderIds,
      customer_id: input.customerId,
    })

    for (const { order, result } of loaded) {
      statuses[order.id] = result
    }

    return new StepResponse<CustomerOrderStatuses>(statuses)
  },
)
