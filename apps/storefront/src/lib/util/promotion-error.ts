/** 套用折價券失敗時給顧客看的訊息，購物車頁和結帳頁共用 */
export const PROMOTION_ERRORS = {
  unknownCode: "折價券代碼無效，請確認後再試一次。",
  notApplied: "這張折價券已失效，或不適用於購物車裡的商品。",
  failed: "無法套用折價券，請稍後再試。",
}

/**
 * Medusa 套用折價券失敗時丟回的是英文（例如
 * "Error setting up the request: The promotion code X is invalid"），
 * 顧客看不懂，這裡換成中文。
 */
export function promotionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "")
  return /promotion code .* (is )?invalid|not found/i.test(message)
    ? PROMOTION_ERRORS.unknownCode
    : PROMOTION_ERRORS.failed
}
