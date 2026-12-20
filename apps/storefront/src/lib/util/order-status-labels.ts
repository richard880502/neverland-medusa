// 訂單狀態的中文字樣，全站共用（查詢訂單狀態頁、會員訂單列表、訂單詳情、帳號總覽）。
// 狀態本身由後端算好（見 docs/order-status.md），這裡只負責顯示用的文字。

import type { OrderLookupResult } from "@lib/data/order-lookup"

export type OrderProgress = NonNullable<OrderLookupResult["progress"]>

const PAYMENT_LABELS: Record<string, string> = {
  not_paid: "尚未付款",
  awaiting: "付款處理中",
  authorized: "已授權，等待請款",
  partially_authorized: "部分授權",
  captured: "已付款",
  completed: "已付款",
  partially_captured: "部分付款",
  failed: "付款失敗",
  refunded: "已退款",
  partially_refunded: "部分退款",
  canceled: "付款已取消",
  requires_action: "付款需要進一步驗證"
}

const ORDER_LABELS: Record<string, string> = {
  pending: "處理中",
  completed: "已完成",
  archived: "已封存",
  canceled: "已取消",
  requires_action: "需要進一步處理"
}

export const getPaymentLabel = (status?: string | null): string => {
  if (!status) {
    return ""
  }

  return PAYMENT_LABELS[status] ?? status
}

export const getOrderLabel = (status?: string | null): string => {
  if (!status) {
    return ""
  }

  return ORDER_LABELS[status] ?? status
}

export const getOrderStageLabel = (progress?: OrderProgress | null): string => {
  // 目前進行到哪個階段的文字；取消或退回時是那句說明。
  if (!progress) {
    return ""
  }

  if (progress.is_failed) {
    return progress.failed_label ?? ""
  }

  return progress.stage_labels[progress.active_index] ?? ""
}

export type OrderStageTone = "failed" | "done" | "active"

export const getOrderStageTone = (progress?: OrderProgress | null): OrderStageTone => {
  // 標籤要用哪種樣式：失敗（取消、退回）、已完成（最後一個階段）、進行中。
  if (progress?.is_failed) {
    return "failed"
  }

  if (progress && progress.active_index >= progress.stage_labels.length - 1) {
    return "done"
  }

  return "active"
}

export const formatOrderDate = (value?: string | Date | null): string => {
  // 訂單相關日期的顯示格式，例如 2026年12月20日。固定用台灣時間，伺服器和瀏覽器在哪個時區都顯示同一天。
  if (!value) {
    return ""
  }

  return new Date(value).toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Taipei"
  })
}
