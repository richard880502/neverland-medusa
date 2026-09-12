/**
 * 判斷一張 Medusa 促銷碼「現在」是不是還可以被領取／視為可用。
 *
 * 直接查證過（讀 @medusajs/types/dist/promotion/ 的型別定義，不是猜的）：
 * Medusa 的 Promotion 沒有單一的「是否有效」欄位或方法可以查——`status`
 * 是 draft/active/inactive 三態，`limit`/`used` 是用量上限與目前用量，
 * 到期日完全不在 Promotion 本身上，只存在選擇性掛載的 `campaign.ends_at`
 * （沒掛 campaign 的代碼就永遠沒有到期日這個概念）。`computeActions()`
 * 需要完整購物車情境才能算，不能拿來做這種空的有效性檢查。
 *
 * 所以這裡自己組出三個獨立訊號的判斷，這個模組裡任何要用到「這張券還能不能
 * 用」的地方都呼叫這裡，不要各自重新判斷一次。
 */

export type PromotionValiditySignals = {
  status: "draft" | "active" | "inactive"
  limit?: number | null
  used?: number | null
  campaignEndsAt?: Date | string | null
}

export function isPromotionCurrentlyClaimable(
  signals: PromotionValiditySignals,
  now: Date = new Date()
): boolean {
  return describePromotionInvalidReason(signals, now) === null
}

/**
 * 回傳「為什麼不能用」的中文說明，可以用的話回傳 null——跟
 * isPromotionCurrentlyClaimable() 共用同一套判斷邏輯，避免兩個函式各自
 * 判斷卻不一致。
 */
export function describePromotionInvalidReason(
  signals: PromotionValiditySignals,
  now: Date = new Date()
): string | null {
  if (signals.status !== "active") {
    return "這張優惠券目前未啟用。"
  }

  if (signals.limit != null && (signals.used ?? 0) >= signals.limit) {
    return "這張優惠券已達使用上限。"
  }

  if (signals.campaignEndsAt) {
    const endsAt = new Date(signals.campaignEndsAt)
    if (!Number.isNaN(endsAt.getTime()) && endsAt.getTime() < now.getTime()) {
      return "這張優惠券已經過期。"
    }
  }

  return null
}
