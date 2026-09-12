/**
 * 「新訂單管理員通知」專用的 provider——寄給管理員自己看的內部信，跟
 * neverland-notification（客人收的訂單確認信、Resend／SMTP 可切換）完全獨立
 * 註冊在不同的 channel（"admin-order-alert"，見 medusa-config.ts），不會共用
 * 也不會佔用 Resend 的額度。
 *
 * 固定走 SMTP，沒有 Resend 選項——這是刻意的（使用者明確要求「對內的通知
 * 不要跟對外的客人信走同一個系統」），對內通知不需要 Resend 那種交易信
 * 送達率保證，一般信箱帳號（例如 Gmail）就夠用，也讓這組額度完全獨立於
 * 客人訂單信之外，不會互相排擠。
 *
 * 設定來源與優先順序（後台設定 > 環境變數）、行程內快取的原因，
 * 跟 neverland-notification/service.ts 一致，這裡不重複贅述。
 */

import { AbstractNotificationProviderService } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import type {
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import nodemailer, { type Transporter } from "nodemailer"
import { render } from "@react-email/components"

import { newOrderAlertEmail } from "./emails/new-order-alert"
import { getAdminOrderAlertRuntimeConfig } from "./lib/runtime-config"

export interface NeverlandAdminAlertOptions {
  from_name?: string
  from_email?: string
  smtp_host?: string
  smtp_port?: string
  smtp_secure?: string
  smtp_user?: string
  smtp_password?: string
}

type InjectedDependencies = {
  logger: Logger
}

enum Templates {
  NEW_ORDER_ALERT = "new-order-alert",
}

interface ResolvedConfig {
  fromHeader: string
  smtpHost?: string
  smtpPort?: number
  smtpSecure?: boolean
  smtpUser?: string
  smtpPassword?: string
}

class NeverlandAdminAlertProviderService extends AbstractNotificationProviderService {
  static identifier = "neverland-admin-alert"

  private options: NeverlandAdminAlertOptions
  private logger: Logger
  private smtpTransporterCache: { key: string; transporter: Transporter } | null = null

  constructor({ logger }: InjectedDependencies, options: NeverlandAdminAlertOptions) {
    super()
    this.options = options
    this.logger = logger
  }

  /**
   * 刻意不因缺設定而 throw——這組設定完全可以只存在資料庫（後台「新訂單
   * 管理員通知」頁編輯），啟動時環境變數留空合理。留空時 send() 會直接
   * 略過寄信（見下方說明），不影響客人收到的訂單確認信。
   */
  static validateOptions(_options: Record<string, unknown>): void {}

  private resolveConfig(): ResolvedConfig {
    const stored = getAdminOrderAlertRuntimeConfig() ?? {}

    const fromEmail = stored.from_email || this.options.from_email || ""
    const fromName = stored.from_name || this.options.from_name || ""
    const fromHeader = fromName ? `"${fromName}" <${fromEmail}>` : fromEmail

    const smtpPortRaw = stored.smtp_port || this.options.smtp_port
    const smtpSecureRaw = stored.smtp_secure ?? this.options.smtp_secure

    return {
      fromHeader,
      smtpHost: stored.smtp_host || this.options.smtp_host,
      smtpPort: smtpPortRaw ? Number(smtpPortRaw) : undefined,
      smtpSecure: smtpSecureRaw === "true",
      smtpUser: stored.smtp_user || this.options.smtp_user,
      smtpPassword: stored.smtp_password || this.options.smtp_password,
    }
  }

  private getSmtpTransporter(config: ResolvedConfig): Transporter {
    const key = `${config.smtpHost}:${config.smtpPort}:${config.smtpSecure}:${config.smtpUser}`
    if (this.smtpTransporterCache?.key === key) {
      return this.smtpTransporterCache.transporter
    }

    const transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      auth: {
        user: config.smtpUser,
        pass: config.smtpPassword,
      },
    })

    this.smtpTransporterCache = { key, transporter }
    return transporter
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    if (notification.template !== Templates.NEW_ORDER_ALERT) {
      this.logger.error(
        `[neverland-admin-alert] 找不到範本：${notification.template}`
      )
      return {}
    }

    const config = this.resolveConfig()

    // 沒設定 SMTP 主機就當作「這個功能還沒開」，安靜略過——不噴錯誤、
    // 不影響任何其他流程。管理員還沒去設定頁填資料時這是預期狀態。
    if (!config.smtpHost) {
      return {}
    }

    if (!config.fromHeader || !config.smtpPort || !config.smtpUser || !config.smtpPassword) {
      this.logger.warn(
        "[neverland-admin-alert] SMTP 主機已填但其他欄位（寄件地址／連接埠／帳號／密碼）不完整，略過本次通知。請至後台「新訂單管理員通知」設定頁補齊。"
      )
      return {}
    }

    const html = await render(newOrderAlertEmail(notification.data as never))

    try {
      const transporter = this.getSmtpTransporter(config)
      const info = await transporter.sendMail({
        from: config.fromHeader,
        to: notification.to,
        subject: `新訂單通知 #${(notification.data as { orderCode?: string })?.orderCode ?? ""}`,
        html,
      })
      return { id: info.messageId }
    } catch (error) {
      this.logger.error(
        `[neverland-admin-alert] 寄信失敗：${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return {}
    }
  }
}

export default NeverlandAdminAlertProviderService
