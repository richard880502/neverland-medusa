/**
 * 建立 Discord 的新訂單通知與測試訊息。
 * Discord 是外部服務，訊息故意不包含客人的姓名與 Email；
 * 工作人員請透過後台訂單連結查看完整資料。
 */

import type { NewOrderAlertProps } from "../emails/new-order-alert"
import type {
  DiscordEmbed,
  DiscordEmbedField,
  DiscordWebhookPayload,
} from "../../../lib/discord-webhook"
import type { AdminOrderAlertRuntimeConfig } from "./runtime-config"
import { formatAmount } from "../../../lib/format-amount"

const COLOR_PAID = 0x2e7d32
const COLOR_AWAITING_PAYMENT = 0xf9a825
const DISCORD_FIELD_VALUE_LIMIT = 1024

export function resolveDiscordWebhookUrl(
  stored: AdminOrderAlertRuntimeConfig
): string | undefined {
  const storedUrl = stored.discord_webhook_url?.trim()
  if (storedUrl) {
    return storedUrl
  }

  const envUrl = process.env.ADMIN_ORDER_ALERT_DISCORD_WEBHOOK_URL?.trim()
  return envUrl || undefined
}

export function buildDiscordOrderAlert(
  props: NewOrderAlertProps
): DiscordWebhookPayload {
  const fields: DiscordEmbedField[] = [
    {
      name: "金額",
      value: formatAmount(props.total, props.currencyCode),
      inline: true,
    },
    {
      name: "付款狀態",
      value: props.isAwaitingPayment ? "尚未付款" : "已付款",
      inline: true,
    },
  ]

  const items = props.items ?? []
  if (items.length) {
    const productValue = items
      .map((item) => `${item.product_title ?? "商品"} x${item.quantity}`)
      .join("\n")
    const value =
      productValue.length > DISCORD_FIELD_VALUE_LIMIT
        ? `${productValue.slice(0, DISCORD_FIELD_VALUE_LIMIT - 1)}…`
        : productValue
    fields.push({ name: "商品", value })
  }

  const embed: DiscordEmbed = {
    title: `新訂單 #${props.orderCode}${props.isAwaitingPayment ? "（尚未付款）" : ""}`,
    color: props.isAwaitingPayment ? COLOR_AWAITING_PAYMENT : COLOR_PAID,
    fields,
    timestamp: new Date().toISOString(),
  }

  if (props.adminOrderUrl) {
    embed.url = props.adminOrderUrl
    embed.description = "到後台查看訂單"
  }

  return { embeds: [embed] }
}

export function buildDiscordTestMessage(): DiscordWebhookPayload {
  return {
    embeds: [
      {
        title: "Neverland 新訂單通知測試",
        description: "看到這則訊息代表設定正確，之後每筆新訂單都會通知到這個頻道。",
        color: COLOR_PAID,
      },
    ],
  }
}
