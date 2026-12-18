/**
 * 「新訂單管理員通知」設定的行程內共享快取。
 *
 * 跟 neverland-notification/lib/runtime-config.ts 是完全獨立的兩份快取，
 * 刻意不共用——這個 provider 走自己的一組 SMTP 帳號（後台「新訂單管理員
 * 通知」設定頁），跟客人收到的「訂單通知信」（Resend／SMTP 可切換）完全
 * 分開，即使兩邊剛好填同一個 Gmail 帳號也要各自存一份，不能互相影響。
 * 原因說明見該檔案；這裡不重複贅述，只是同一模式套用在第二個 provider。
 */

export interface AdminOrderAlertRuntimeConfig {
  to_email?: string
  from_name?: string
  from_email?: string
  smtp_host?: string
  smtp_port?: string
  smtp_secure?: string
  smtp_user?: string
  smtp_password?: string
  discord_webhook_url?: string
}

let current: AdminOrderAlertRuntimeConfig | null = null

export function setAdminOrderAlertRuntimeConfig(
  values: AdminOrderAlertRuntimeConfig
): void {
  current = values
}

export function getAdminOrderAlertRuntimeConfig(): AdminOrderAlertRuntimeConfig | null {
  return current
}
