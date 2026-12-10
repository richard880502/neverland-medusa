/**
 * Medusa 套用折價券失敗時丟回的是英文（例如
 * "Error setting up the request: The promotion code X is invalid"），
 * 顧客看不懂，這裡換成中文。
 */
export function promotionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "")
  if (/promotion code .* (is )?invalid|not found/i.test(message)) {
    return "折價券代碼無效，請確認後再試一次。"
  }
  return "無法套用折價券，請稍後再試。"
}
