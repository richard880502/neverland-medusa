/**
 * 台灣外島（離島）宅配運費。
 *
 * 正式站（WooCommerce）的「台灣外島」運送區域以郵遞區號比對：
 * 連江（馬祖）209–212、澎湖 880–885、金門 890–894／896、綠島／蘭嶼 951–952。
 * 這些地址的郵局宅配一律 NT$220、不適用滿額免運；其他地址維持原本的
 * 郵局宅配（NT$80，滿 NT$2,000 免運）。
 *
 * Medusa 的運送選項價格規則（admin API）只接受 item_total，無法用郵遞區號
 * 定價，所以改用「運送選項規則」：本島與外島各是一個郵局宅配選項，
 * 規則比對下面這個 context 欄位（由 workflows/hooks/shipping-options-context.ts
 * 依購物車收件地址填入）。選項列表、加入運送方式、地址變更後的重新整理、
 * 以及結帳驗證都吃同一份規則，所以不依賴前台。
 */

/** 放進 shipping options context 的欄位名稱，也是運送選項規則的 attribute */
export const OUTLYING_ISLAND_CONTEXT_KEY = "is_outlying_island"

export const OUTLYING_ISLAND_POSTAL_CODES: ReadonlySet<string> = new Set([
  // 連江縣（馬祖）
  "209",
  "210",
  "211",
  "212",
  // 澎湖縣
  "880",
  "881",
  "882",
  "883",
  "884",
  "885",
  // 金門縣
  "890",
  "891",
  "892",
  "893",
  "894",
  "896",
  // 臺東縣綠島、蘭嶼
  "951",
  "952",
])

/** 只看前三碼（三碼與 3+2／3+3 碼郵遞區號都能判斷） */
export function isOutlyingIslandPostalCode(
  postalCode?: string | null
): boolean {
  const digits = String(postalCode ?? "").replace(/\D/g, "")
  return digits.length >= 3 && OUTLYING_ISLAND_POSTAL_CODES.has(digits.slice(0, 3))
}

type ShippingOptionRule = {
  attribute?: string | null
  operator?: string | null
  value?: string | string[] | null
}

/**
 * 這個運送選項的外島規則是否允許目前的收件地址。
 * 沒有外島規則的選項（超商取貨等）一律允許。
 * 規則語意與 Medusa 履約模組相同：context 值轉成字串後比對。
 */
export function isOptionAllowedForAddress(
  rules: ShippingOptionRule[] | null | undefined,
  isOutlyingIsland: boolean
): boolean {
  const contextValue = `${isOutlyingIsland}`

  return (rules ?? [])
    .filter((rule) => rule.attribute === OUTLYING_ISLAND_CONTEXT_KEY)
    .every((rule) => {
      const values = Array.isArray(rule.value) ? rule.value : [rule.value]
      switch (rule.operator) {
        case "eq":
          return contextValue === values[0]
        case "ne":
          return contextValue !== values[0]
        case "in":
          return values.includes(contextValue)
        case "nin":
          return !values.includes(contextValue)
        default:
          return false
      }
    })
}
