/**
 * 「建立物流單」區塊的顯示規則。
 *
 * 純函式、不 import React：徽章文字與提示句要能直接單元測試。時間格式沿用
 * order-emails-display 的 formatEmailTime，同一頁不會出現兩種時間寫法。
 */

import { formatEmailTime } from "./order-emails-display"

export type LogisticsAttempt = {
  status: "pending" | "failed" | "rejected" | "created"
  attempts: number
  last_error: string | null
  last_attempt_at: string | null
  next_attempt_at: string | null
}

export type AttemptBadge = {
  label: string
  color: "green" | "orange" | "red" | "grey"
}

const STATUS_BADGES: Record<LogisticsAttempt["status"], AttemptBadge> = {
  pending: { label: "建立中", color: "orange" },
  failed: { label: "還沒建成", color: "red" },
  rejected: { label: "需要處理", color: "red" },
  created: { label: "已建立", color: "green" },
}

/** 建單狀態徽章，文字用管理員看得懂的說法，不直接丟 status 原文 */
export function attemptBadge(status: LogisticsAttempt["status"]): AttemptBadge {
  return STATUS_BADGES[status]
}

/** 下一步建議：失敗要說清楚會不會自動重試，不然管理員只能一直按按鈕 */
export function attemptHint(attempt: LogisticsAttempt): string {
  if (attempt.status === "pending") {
    return "正在向綠界建立，請稍候再重新整理。"
  }

  if (attempt.status === "created") {
    return ""
  }

  if (attempt.status === "rejected") {
    return "不會自動重試。排除問題後，按「建立物流單」再試一次。"
  }

  return attempt.next_attempt_at
    ? `系統會自動再試，下次約 ${formatEmailTime(attempt.next_attempt_at)}。`
    : "已經停止自動重試，請按「建立物流單」再試一次。"
}
