/**
 * 把一筆優惠券錢包紀錄分類到查詢頁的三個分頁之一。
 *
 * 故意接受一個「這張券現在還有效嗎」的預先算好的布林值，不是整包
 * PromotionDTO——有效性判斷（三個訊號）已經在 lib/promotion-validity.ts
 * 做過一次，這裡不重複判斷，只負責把「已使用／有效／已失效」三種情況
 * 對應到分頁名稱，保持這個函式本身極簡單、好測試。
 */

export type WalletTab = "available" | "used" | "expired"

export function classifyWalletEntry(
  entry: { used_at: Date | string | null },
  promotionCurrentlyValid: boolean
): WalletTab {
  if (entry.used_at) {
    return "used"
  }

  return promotionCurrentlyValid ? "available" : "expired"
}
