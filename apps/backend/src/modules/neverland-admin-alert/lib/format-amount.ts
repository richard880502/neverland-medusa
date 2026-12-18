/**
 * 將金額依幣別格式化，TWD 沿用原本的 NT$ 顯示方式。
 */

export function formatAmount(
  amount: number | string | undefined,
  currencyCode: string
): string {
  const value = Number(amount ?? 0)
  if (currencyCode.toLowerCase() === "twd") {
    return `NT$${Math.round(value).toLocaleString("zh-TW")}`
  }
  return new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: currencyCode.toUpperCase(),
  }).format(value)
}
