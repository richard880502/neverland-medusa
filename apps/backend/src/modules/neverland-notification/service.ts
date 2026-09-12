/**
 * 統一的通知信 Provider：後台可以在「訂單通知信」設定頁切換要用 Resend 還是
 * SMTP（例如 Gmail），不需要改程式碼或重新部署。
 *
 * ## 為什麼是一個 provider 內部分流，不是註冊兩個 Medusa provider
 *
 * Medusa 的 notification module 在同一個 channel 有多個 provider 時，只用
 * `.find()` 取第一個相符的（見
 * node_modules/@medusajs/notification/dist/services/notification-module-service.js），
 * 沒有機制讓呼叫端指定「這次要用哪一個」。如果註冊兩個 provider（一個 Resend、
 * 一個 SMTP）在同一個 "email" channel，實際會用到的永遠是**設定順序上第一個**，
 * 後台切換選項完全不會生效——這就是刻意選擇單一 provider、內部依設定分流的
 * 原因，不是偷懶。
 *
 * ## 設定來源與優先順序
 *
 * 跟綠界金流一致：**後台設定（資料庫）> 環境變數**。因為 provider 是模組隔離的
 * （無法自己解析 `neverland_settings`），後台設定要靠
 * `workflows/steps/send-notification.ts` 在呼叫送信前，先把資料庫值推進
 * `lib/runtime-config.ts` 這個行程內快取，這裡再讀快取；快取是空的（例如還沒有
 * 任何一次送信發生過）就退回建構時的環境變數，永遠不會因為缺設定而完全無法動作。
 */

import {
  AbstractNotificationProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import type {
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import { Resend } from "resend"
import nodemailer, { type Transporter } from "nodemailer"
import { render } from "@react-email/components"

import { adminResetPasswordEmail } from "./emails/admin-reset-password"
import { awaitPaymentEmail } from "./emails/await-payment"
import { orderPlacedEmail } from "./emails/order-placed"
import { orderShippedEmail } from "./emails/order-shipped"
import { orderTransferRequestEmail } from "./emails/order-transfer-request"
import { resetPasswordEmail } from "./emails/reset-password"
import { stockAlertEmail } from "./emails/stock-alert"
import { verifyEmail } from "./emails/verify-email"
import { getNotificationRuntimeConfig } from "./lib/runtime-config"

export interface NeverlandNotificationOptions {
  provider?: "resend" | "smtp"
  from_name?: string
  from_email?: string
  reply_to?: string
  resend_api_key?: string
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
  ORDER_PLACED = "order-placed",
  // 低庫存示警／售完通知共用一個範本、一個 template id——兩者的差異
  // （標題語氣、顏色)是靠 data.level（"low" | "out"）決定的，不是靠選
  // 不同的 template，見 emails/stock-alert.tsx。
  STOCK_ALERT = "stock-alert",
  // ATM／CVS／BARCODE 訂單提早建立（待付款）時寄的信，見
  // subscribers/order-placed.ts 依 payment_status 分流的判斷。
  AWAIT_PAYMENT = "await-payment",
  // 忘記密碼／Email 驗證——Medusa Auth Module 只會 emit 事件，不會寄信
  // （見 subscribers/auth-password-reset.ts、auth-verification-requested.ts
  // 檔頭說明），這兩個範本是那兩個事件唯一的寄信管道。
  RESET_PASSWORD = "reset-password",
  VERIFY_EMAIL = "verify-email",
  // 後台管理員帳號的密碼重設信，跟 RESET_PASSWORD（顧客版）分開——連結指向
  // Medusa 後台 /app/reset-password，不是 WordPress 前台，見
  // workflows/send-admin-password-reset-email.ts。
  ADMIN_RESET_PASSWORD = "admin-reset-password",
  // 會員要求把一筆舊訪客訂單認領到自己名下時，寄給該訂單「當初結帳用的
  // email」的確認信——見 subscribers/order-transfer-requested.ts。
  ORDER_TRANSFER_REQUEST = "order-transfer-request",
  // 管理員在後台對訂單按下「Create shipment」（標記出貨）時寄給客人——
  // 見 subscribers/shipment-created.ts 監聽 Medusa 內建的
  // `shipment.created` 事件，以及 workflows/send-order-shipped-email.ts
  // 開頭「為什麼不能靠綠界物流狀態碼觸發」的說明。
  ORDER_SHIPPED = "order-shipped",
}

const templates: Record<string, (props: unknown) => React.ReactNode> = {
  [Templates.ORDER_PLACED]: orderPlacedEmail as (props: unknown) => React.ReactNode,
  [Templates.STOCK_ALERT]: stockAlertEmail as (props: unknown) => React.ReactNode,
  [Templates.AWAIT_PAYMENT]: awaitPaymentEmail as (props: unknown) => React.ReactNode,
  [Templates.RESET_PASSWORD]: resetPasswordEmail as (props: unknown) => React.ReactNode,
  [Templates.VERIFY_EMAIL]: verifyEmail as (props: unknown) => React.ReactNode,
  [Templates.ADMIN_RESET_PASSWORD]: adminResetPasswordEmail as (props: unknown) => React.ReactNode,
  [Templates.ORDER_TRANSFER_REQUEST]: orderTransferRequestEmail as (props: unknown) => React.ReactNode,
  [Templates.ORDER_SHIPPED]: orderShippedEmail as (props: unknown) => React.ReactNode,
}

interface ResolvedConfig {
  provider: "resend" | "smtp"
  fromEmail: string
  /**
   * 完整的 RFC 5322 From 表頭，例如 `"Neverland" <no-reply@neverland-shop.com>`
   * ——沒有設定寄件人名稱時就是純 email。Resend／nodemailer 都吃這個格式，
   * 收件端的信箱軟體（Gmail、Apple Mail…）會拿這裡的名稱當「寄件人」顯示，
   * 而不是把帳號那半段（例如「no-reply」）當成看起來像名字的東西直接秀出來。
   */
  fromHeader: string
  replyTo?: string
  resendApiKey?: string
  smtpHost?: string
  smtpPort?: number
  smtpSecure?: boolean
  smtpUser?: string
  smtpPassword?: string
}

class NeverlandNotificationProviderService extends AbstractNotificationProviderService {
  static identifier = "neverland-notification"

  private options: NeverlandNotificationOptions
  private logger: Logger
  private resendClientCache: { apiKey: string; client: Resend } | null = null
  private smtpTransporterCache: { key: string; transporter: Transporter } | null = null

  constructor({ logger }: InjectedDependencies, options: NeverlandNotificationOptions) {
    super()
    this.options = options
    this.logger = logger
  }

  /**
   * 刻意不在這裡因為缺少設定而 throw：設定可以只存在資料庫（後台的
   * 「訂單通知信」頁編輯），啟動時環境變數是空的完全合理——理由跟
   * ecpay-payment/service.ts 的 validateOptions() 一致。
   */
  static validateOptions(_options: Record<string, unknown>): void {
    // 真正的必填檢查放在 send()，那時才是真的需要設定的時機。
  }

  /**
   * 合併後台設定（資料庫，透過行程內快取）與建構時的環境變數，
   * 後台設定優先——跟 ecpay-payment/service.ts 的 resolveOptions() 同一個模式。
   */
  private resolveConfig(): ResolvedConfig {
    const stored = getNotificationRuntimeConfig() ?? {}

    const provider = (stored.provider || this.options.provider || "resend") as
      | "resend"
      | "smtp"
    const fromEmail = stored.from_email || this.options.from_email || ""
    const fromName = stored.from_name || this.options.from_name || ""
    const fromHeader = fromName ? `"${fromName}" <${fromEmail}>` : fromEmail
    const replyTo = stored.reply_to || this.options.reply_to || undefined

    const smtpPortRaw = stored.smtp_port || this.options.smtp_port
    const smtpSecureRaw = stored.smtp_secure ?? this.options.smtp_secure

    return {
      provider,
      fromEmail,
      fromHeader,
      replyTo,
      resendApiKey: stored.resend_api_key || this.options.resend_api_key,
      smtpHost: stored.smtp_host || this.options.smtp_host,
      smtpPort: smtpPortRaw ? Number(smtpPortRaw) : undefined,
      smtpSecure: smtpSecureRaw === "true",
      smtpUser: stored.smtp_user || this.options.smtp_user,
      smtpPassword: stored.smtp_password || this.options.smtp_password,
    }
  }

  private getResendClient(apiKey: string): Resend {
    if (this.resendClientCache?.apiKey === apiKey) {
      return this.resendClientCache.client
    }
    const client = new Resend(apiKey)
    this.resendClientCache = { apiKey, client }
    return client
  }

  /**
   * Transporter 快取用 host/port/user/password 組出的 key，設定一改（例如
   * 後台切換 SMTP 帳號）就會建立新的 transporter，不會沿用舊連線設定。
   */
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
    const template = templates[notification.template ?? ""]

    if (!template) {
      this.logger.error(
        `[neverland-notification] 找不到範本：${notification.template}`
      )
      return {}
    }

    const config = this.resolveConfig()

    if (!config.fromEmail) {
      this.logger.error(
        "[neverland-notification] 缺少寄件地址（from_email）。請到後台「訂單通知信」設定頁填寫。"
      )
      return {}
    }

    // 先統一 render 成 HTML 字串：Resend SDK 可以直接吃 React 節點自己 render，
    // 但 Nodemailer 只吃字串，統一先轉換讓兩條寄信路徑共用同一份渲染結果，
    // 保證不管後台選哪一種寄信方式，客人收到的信件內容都完全一致。
    const html = await render(template(notification.data))
    const subject = this.getSubject(notification.template ?? "", notification.data)

    try {
      if (config.provider === "smtp") {
        return await this.sendViaSmtp(notification.to, subject, html, config)
      }
      return await this.sendViaResend(notification.to, subject, html, config)
    } catch (error) {
      this.logger.error(
        `[neverland-notification] 寄信失敗（${config.provider}）：${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return {}
    }
  }

  private getSubject(template: string, data: unknown): string {
    switch (template) {
      case Templates.ORDER_PLACED:
        return "訂單確認 - Neverland"
      case Templates.AWAIT_PAYMENT: {
        const orderData = data as {
          order?: {
            display_id?: number | string
            metadata?: { order_code?: string | null } | null
          }
        }
        const orderCode =
          orderData.order?.metadata?.order_code ?? orderData.order?.display_id ?? ""
        return `訂單 #${orderCode} 待付款 - Neverland`
      }
      case Templates.STOCK_ALERT: {
        const alertData = data as {
          level?: "low" | "out"
          product?: { title?: string; variant_title?: string }
        }
        const variant =
          alertData.product?.variant_title &&
          alertData.product.variant_title !== "Default variant"
            ? `（${alertData.product.variant_title}）`
            : ""
        const productLabel = `${alertData.product?.title ?? "商品"}${variant}`
        return alertData.level === "out"
          ? `售完通知：${productLabel} - Neverland`
          : `低庫存示警：${productLabel} - Neverland`
      }
      case Templates.RESET_PASSWORD:
        return "重設您的密碼 - Neverland"
      case Templates.VERIFY_EMAIL:
        return "驗證您的 Email - Neverland"
      case Templates.ADMIN_RESET_PASSWORD:
        return "重設您的後台管理密碼 - Neverland"
      case Templates.ORDER_TRANSFER_REQUEST: {
        const transferData = data as { orderCode?: string }
        return `訂單 #${transferData.orderCode ?? ""} 的認領請求 - Neverland`
      }
      case Templates.ORDER_SHIPPED: {
        const shippedData = data as { orderCode?: string | number }
        return `訂單 #${shippedData.orderCode ?? ""} 已出貨 - Neverland`
      }
      default:
        return "Neverland 通知"
    }
  }

  private async sendViaResend(
    to: string,
    subject: string,
    html: string,
    config: ResolvedConfig
  ): Promise<ProviderSendNotificationResultsDTO> {
    if (!config.resendApiKey) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "寄信方式選了 Resend，但缺少 Resend API Key。請到後台「訂單通知信」設定頁填寫。"
      )
    }

    const client = this.getResendClient(config.resendApiKey)

    const { data, error } = await client.emails.send({
      from: config.fromHeader,
      to: [to],
      subject,
      html,
      ...(config.replyTo ? { replyTo: config.replyTo } : {}),
    })

    if (error || !data) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        error?.message ?? "Resend 回應沒有內容"
      )
    }

    return { id: data.id }
  }

  private async sendViaSmtp(
    to: string,
    subject: string,
    html: string,
    config: ResolvedConfig
  ): Promise<ProviderSendNotificationResultsDTO> {
    if (!config.smtpHost || !config.smtpPort || !config.smtpUser || !config.smtpPassword) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "寄信方式選了 SMTP，但主機／連接埠／帳號／密碼有缺漏。請到後台「訂單通知信」設定頁填寫完整。"
      )
    }

    const transporter = this.getSmtpTransporter(config)

    const info = await transporter.sendMail({
      from: config.fromHeader,
      to,
      subject,
      html,
      ...(config.replyTo ? { replyTo: config.replyTo } : {}),
    })

    return { id: info.messageId }
  }
}

export default NeverlandNotificationProviderService
