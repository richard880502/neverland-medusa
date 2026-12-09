/**
 * Medusa 內建的 pp_system_default（前台顯示「測試付款」）會直接授權、不收錢。
 * 正式站不能讓它完成購物車：就算後台區域忘了拿掉、或有人直接打 Store API
 * 建 session，complete-cart validate hook 也會擋下。
 *
 * NODE_ENV 不是 production（本機、測試）預設允許；production 只有在
 * ALLOW_TEST_PAYMENT=true 時允許（例如需要測試付款的 staging）。
 */
export const TEST_PAYMENT_PROVIDER_ID = "pp_system_default"

export function isTestPaymentAllowed(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.ALLOW_TEST_PAYMENT === "true") {
    return true
  }
  if (env.ALLOW_TEST_PAYMENT === "false") {
    return false
  }
  return env.NODE_ENV !== "production"
}
