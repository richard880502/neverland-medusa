/**
 * 把促銷碼的 application_method 組成一句人看得懂的中文說明（例如「折扣
 * 10%」／「折抵 NT$100」），在領取/發券當下算一次、存進 wallet entry 的
 * `description` 欄位——不是每次列出錢包都重新組字串，是因為這個文案只跟
 * 「當初領到的是什麼」有關，不需要跟著 promotion 之後的變動即時更新
 * （有效性才需要即時查，見 lib/promotion-validity.ts 的說明）。
 *
 * 這個專案目前只有 TWD 一個幣別（見 setup-taiwan-shipping.js 等既有腳本），
 * 固定金額一律不顯示小數位，跟 WordPress 端 neverland_medusa_format_amount()
 * 的 TWD 分支同一個顯示慣例。
 */

export type DescribableApplicationMethod = {
  type?: "percentage" | "fixed" | string | null
  value?: number | null
  currency_code?: string | null
}

export function describePromotionForDisplay(
  applicationMethod: DescribableApplicationMethod | null | undefined
): string {
  if (!applicationMethod || applicationMethod.value == null) {
    return "優惠券"
  }

  if (applicationMethod.type === "percentage") {
    return `折扣 ${applicationMethod.value}%`
  }

  if (applicationMethod.type === "fixed") {
    const formatted = Math.round(applicationMethod.value).toLocaleString("en-US")
    const currency = (applicationMethod.currency_code ?? "twd").toLowerCase()
    const prefix = "twd" === currency ? "NT$" : `${currency.toUpperCase()} `
    return `折抵 ${prefix}${formatted}`
  }

  return "優惠券"
}
