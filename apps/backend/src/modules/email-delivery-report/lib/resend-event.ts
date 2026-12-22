/**
 * 把 Resend webhook 的內容轉成我們要存的「送達結果」，以及判斷規則。
 *
 * 只留信件編號、結果和時間；收件人、主旨等客人資料不存。
 */

export const DELIVERY_STATUSES = ["delivered", "bounced", "complained", "suppressed", "failed"] as const
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number]

export type DeliveryReport = {
  /** Resend 的信件編號，等於 notification.external_id */
  email_id: string
  status: DeliveryStatus
  /** 事件發生的時間（ISO 8601） */
  reported_at: string
}

function isDeliveryStatus(value: string): value is DeliveryStatus {
  return (DELIVERY_STATUSES as readonly string[]).includes(value)
}

export function parseResendEvent(body: unknown): DeliveryReport | null {
  try {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return null
    }

    const event = body as {
      type?: unknown
      created_at?: unknown
      data?: unknown
    }

    const type = event.type
    if (typeof type !== "string" || !type.startsWith("email.")) {
      return null
    }

    const status = type.slice("email.".length)
    if (!isDeliveryStatus(status)) {
      return null
    }

    if (typeof event.data !== "object" || event.data === null || Array.isArray(event.data)) {
      return null
    }

    const data = event.data as { email_id?: unknown }
    const emailId = data.email_id
    if (typeof emailId !== "string" || emailId.length === 0) {
      return null
    }

    const createdAt = event.created_at
    if (typeof createdAt !== "string") {
      return null
    }

    const date = new Date(createdAt)
    if (Number.isNaN(date.getTime())) {
      return null
    }

    return {
      email_id: emailId,
      status,
      reported_at: date.toISOString(),
    }
  } catch {
    return null
  }
}

export function isUndeliverable(status: DeliveryStatus): boolean {
  // 客人確定收不到這封信
  return status === "bounced" || status === "suppressed" || status === "failed"
}

export function isNewerReport(
  reportedAt: string,
  saved?: { reported_at: string | Date } | null
): boolean {
  // Resend 會重送，順序也不保證，所以只認時間比較新的事件
  if (!saved) {
    return true
  }

  const savedTime =
    saved.reported_at instanceof Date
      ? saved.reported_at.getTime()
      : new Date(saved.reported_at).getTime()

  return new Date(reportedAt).getTime() > savedTime
}
