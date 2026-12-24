/**
 * 一張物流單現在能不能呼叫綠界取消 API 的判斷（純函式，方便測試）。
 *
 * 只擋「我們自己已經確定不該取消」的情況；貨態上能不能取消（例如已經在門市
 * 寄件）綠界官方頁面沒有列出，交給綠界判斷，它會回錯誤訊息。
 *
 * 2026-12-11 在綠界測試站實測過的回應：
 *   - 正常取消：`1|OK`，之後查詢 LogisticsStatus 變成 `9999`
 *   - 重複取消：`0|統一物流 - 取消訂單失敗(訂單已取消)`
 *   - 驗證碼錯誤：`0|無相關訂單可提供取消。`
 */

import { CANCELLABLE_SUB_TYPES } from "./constants"

export interface CancellableOrderLike {
  logistics_sub_type?: string | null
  all_pay_logistics_id?: string | null
  cvs_payment_no?: string | null
  cvs_validation_no?: string | null
  semantic_stage?: string | null
  canceled_at?: Date | string | null
}

export type CancelEligibility = { ok: true } | { ok: false; reason: string }

export function checkCancelEligibility(
  order: CancellableOrderLike
): CancelEligibility {
  if (order.canceled_at) {
    return { ok: false, reason: "這張物流單已經取消過了。" }
  }

  if (!CANCELLABLE_SUB_TYPES.includes(order.logistics_sub_type ?? "")) {
    return {
      ok: false,
      reason:
        "綠界只有 7-ELEVEN 店到店提供取消 API；全家／萊爾富／OK 的物流單" +
        "請到綠界廠商後台處理，或不寄件讓寄貨編號自然失效。",
    }
  }

  if (
    !order.all_pay_logistics_id ||
    !order.cvs_payment_no ||
    !order.cvs_validation_no
  ) {
    return {
      ok: false,
      reason: "這張物流單缺少物流交易編號、寄貨編號或驗證碼，無法向綠界取消。",
    }
  }

  // semantic_stage 有值代表包裹已經交給超商、到店、被取走或已退回（見 status-semantics.ts），
  // 這時候取消只會讓我們的紀錄跟實際狀況脫節。
  if (order.semantic_stage) {
    return {
      ok: false,
      reason: "包裹已經交給超商（或已到店、被取走、退回），不能取消物流單。",
    }
  }

  return { ok: true }
}

/** 綠界回「訂單已取消」：代表那邊已經是取消狀態（例如有人在綠界後台先取消了） */
export function isAlreadyCanceledMessage(message: string | undefined): boolean {
  return Boolean(message && message.includes("訂單已取消"))
}
