/**
 * Discord 新訂單訊息、網址解析與金額格式化的單元測試。
 */

import type { NewOrderAlertProps } from "../../emails/new-order-alert"
import { formatAmount } from "../../../../lib/format-amount"
import {
  buildDiscordOrderAlert,
  buildDiscordTestMessage,
  resolveDiscordWebhookUrl,
} from "../discord-order-alert"

const CUSTOMER_NAME = "測試客人姓名"
const CUSTOMER_EMAIL = "customer-secret@example.com"
const ADMIN_ORDER_URL = "https://admin.example.com/orders/1001"

const baseProps: NewOrderAlertProps = {
  orderCode: "1001",
  total: 1234.4,
  currencyCode: "TWD",
  customerEmail: CUSTOMER_EMAIL,
  customerName: CUSTOMER_NAME,
  items: [{ product_title: "測試商品", quantity: 2 }],
  adminOrderUrl: ADMIN_ORDER_URL,
  isAwaitingPayment: false,
}

describe("buildDiscordOrderAlert", () => {
  it("已付款與尚未付款使用不同標題、顏色和狀態", () => {
    const paidEmbed = buildDiscordOrderAlert(baseProps).embeds?.[0]
    const awaitingEmbed = buildDiscordOrderAlert({
      ...baseProps,
      isAwaitingPayment: true,
    }).embeds?.[0]

    expect(paidEmbed?.title).toBe("新訂單 #1001")
    expect(paidEmbed?.color).toBe(0x2e7d32)
    expect(paidEmbed?.fields).toEqual(
      expect.arrayContaining([
        { name: "付款狀態", value: "已付款", inline: true },
      ])
    )
    expect(awaitingEmbed?.title).toBe("新訂單 #1001（尚未付款）")
    expect(awaitingEmbed?.color).toBe(0xf9a825)
    expect(awaitingEmbed?.fields).toEqual(
      expect.arrayContaining([
        { name: "付款狀態", value: "尚未付款", inline: true },
      ])
    )
  })

  it("payload 不包含客人的姓名或 Email", () => {
    const json = JSON.stringify(buildDiscordOrderAlert(baseProps))
    expect(json).not.toContain(CUSTOMER_NAME)
    expect(json).not.toContain(CUSTOMER_EMAIL)
  })

  it("商品欄超過上限時會截斷並以省略號結尾", () => {
    const payload = buildDiscordOrderAlert({
      ...baseProps,
      items: [{ product_title: "很長的商品名稱".repeat(200), quantity: 1 }],
    })
    const productField = payload.embeds?.[0].fields?.find(
      (field) => field.name === "商品"
    )

    expect(productField).toBeDefined()
    expect(productField?.value.length).toBeLessThanOrEqual(1024)
    expect(productField?.value.endsWith("…")).toBe(true)
  })

  it("沒有商品時不建立商品欄", () => {
    const payload = buildDiscordOrderAlert({ ...baseProps, items: [] })
    expect(
      payload.embeds?.[0].fields?.some((field) => field.name === "商品")
    ).toBe(false)
  })
})

describe("buildDiscordTestMessage", () => {
  it("建立測試訊息", () => {
    expect(buildDiscordTestMessage()).toEqual({
      embeds: [
        {
          title: "Neverland 新訂單通知測試",
          description: "看到這則訊息代表設定正確，之後每筆新訂單都會通知到這個頻道。",
          color: 0x2e7d32,
        },
      ],
    })
  })
})

describe("resolveDiscordWebhookUrl", () => {
  const envKey = "ADMIN_ORDER_ALERT_DISCORD_WEBHOOK_URL"
  const originalValue = process.env[envKey]

  beforeEach(() => {
    delete process.env[envKey]
  })

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env[envKey]
    } else {
      process.env[envKey] = originalValue
    }
  })

  it("優先使用已儲存且去除前後空白的網址", () => {
    process.env[envKey] = " https://discord.com/api/webhooks/env/token "
    expect(
      resolveDiscordWebhookUrl({
        discord_webhook_url: " https://discord.com/api/webhooks/stored/token ",
      })
    ).toBe("https://discord.com/api/webhooks/stored/token")
  })

  it("儲存值空白時使用環境變數", () => {
    process.env[envKey] = " https://discord.com/api/webhooks/env/token "
    expect(resolveDiscordWebhookUrl({ discord_webhook_url: "  " })).toBe(
      "https://discord.com/api/webhooks/env/token"
    )
  })

  it("兩邊都空白時回傳 undefined", () => {
    process.env[envKey] = "  "
    expect(resolveDiscordWebhookUrl({})).toBeUndefined()
  })
})

describe("formatAmount", () => {
  it("TWD 四捨五入並格式化千分位", () => {
    expect(formatAmount(1234.4, "TWD")).toBe("NT$1,234")
  })
})
