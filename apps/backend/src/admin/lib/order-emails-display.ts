/**
 * 訂單詳情頁「通知信」區塊的顯示規則。
 *
 * 這裡放的全是純函式：信件模板名稱要翻成管理員看得懂的中文、寄送狀態要
 * 對應成徽章的顏色與文字、時間一律換算成台北時間。抽成獨立檔案（不 import
 * 任何東西）是為了讓這些規則可以被單元測試，widget 本身只負責畫。
 */

export type OrderEmail = {
  id: string
  template: string | null
  to: string
  status: string
  created_at: string
  updated_at: string
  is_resend: boolean
}

export type EmailBadge = {
  label: string
  color: "green" | "orange" | "red" | "grey"
}

const TEMPLATE_TITLES: Record<string, string> = {
  "order-placed": "訂單確認信",
  "await-payment": "待付款通知",
  "order-shipped": "出貨／到店通知",
  "order-transfer-request": "訂單認領確認信",
}

const STATUS_BADGES: Record<string, EmailBadge> = {
  success: { label: "已寄出", color: "green" },
  failure: { label: "寄送失敗", color: "red" },
  pending: { label: "寄送中", color: "orange" },
}

/** 信件標題：模板名稱翻成中文，人工重寄過的信要標出來 */
export function emailTitle(
  email: Pick<OrderEmail, "template" | "is_resend">
): string {
  const base = email.template
    ? TEMPLATE_TITLES[email.template] ?? "通知信"
    : "通知信"

  return email.is_resend ? `${base}（人工重寄）` : base
}

/** 寄送狀態徽章，未知狀態一律顯示「狀態不明」，不要猜 */
export function emailBadge(status: string): EmailBadge {
  return STATUS_BADGES[status] ?? { label: "狀態不明", color: "grey" }
}

const TAIPEI_TIME_FORMATTER = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
})

/**
 * 台北時間的 "2026/12/16 14:05"。
 *
 * 用 formatToParts 自己拼，不依賴 ICU 版本的分隔符；hourCycle 固定 h23，
 * 午夜是 00 而不是 24。無法解析的日期回傳空字串。
 */
export function formatEmailTime(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ""
  }

  const parts = TAIPEI_TIME_FORMATTER.formatToParts(date)
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ""

  const year = pick("year")
  const month = pick("month")
  const day = pick("day")
  const hour = pick("hour")
  const minute = pick("minute")

  if (!year || !month || !day || !hour || !minute) {
    return ""
  }

  return `${year}/${month}/${day} ${hour}:${minute}`
}
