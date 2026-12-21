/**
 * 訂單成立確認信的內容模板。
 *
 * 用 React Email 元件寫，讓 provider（service.ts）可以直接把這個元件的
 * render 結果當成信件 HTML 送出——不用自己拼字串組 HTML。
 *
 * 金額格式化：這個商店目前只服務台灣（currency_code 一律是 "twd"），跟
 * WordPress 橋接外掛 `neverland_medusa_format_amount()` 用同一種「NT$ + 千分位、
 * 無小數」慣例，保持前後台看到的金額格式一致。非 TWD 幣別留一個保守的
 * fallback（含小數位），但目前實際上不會走到這條路徑。
 */

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from "@react-email/components"
import * as React from "react"

import { PREORDER_SHIP_TEXT } from "../../../lib/preorder"

interface OrderPlacedEmailItem {
  id?: string | null
  product_title?: string | null
  variant_title?: string | null
  quantity: number | string
  unit_price: number | string
  thumbnail?: string | null
}

interface OrderPlacedEmailAddress {
  first_name?: string | null
  last_name?: string | null
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  phone?: string | null
}

interface OrderPlacedEmailOrder {
  display_id: number | string
  metadata?: { order_code?: string | null } | null
  email?: string | null
  currency_code: string
  total: number | string
  subtotal?: number | string
  discount_total?: number | string
  shipping_total?: number | string
  tax_total?: number | string
  items?: OrderPlacedEmailItem[] | null
  shipping_address?: OrderPlacedEmailAddress | null
  shipping_methods?: Array<{ name?: string | null }> | null
  customer?: { first_name?: string | null; last_name?: string | null } | null
}

export interface OrderPlacedEmailProps {
  order: OrderPlacedEmailOrder
  /**
   * [medusa_order_status] 訪客訂單查詢頁的網址（2026-09-08 新增）——在此之前
   * 這封信完全沒有附上任何連結，訪客結完帳關掉確認頁之後就再也沒有任何
   * 自助查詢管道，只能回信問客服。網址組合邏輯在
   * workflows/send-order-confirmation.ts（用 transform() 包，不是這裡）。
   * 空字串（理論上不會發生，只有訂單完全沒有 email 時才可能）就不渲染按鈕。
   */
  trackOrderUrl?: string
  /** 貨到付款訂單：顯示「取貨付款」說明（workflows/send-order-confirmation.ts 偵測） */
  isCashOnDelivery?: boolean
  /** 銀行轉帳訂單：匯款資訊與等待收款說明（workflows/send-order-confirmation.ts 組裝）；其他付款方式為 null */
  bankTransfer?: {
    account_name: string
    bank_name: string
    account_number: string
    instructions: string
    notice: string
    configured: boolean
  } | null
  /** 預購品項的 id（workflows/send-order-confirmation.ts 查好傳入），信裡標示預購與出貨時間 */
  preorderItemIds?: string[]
}

function formatAmount(amount: number | string | undefined, currencyCode: string): string {
  const value = Number(amount ?? 0)

  if (currencyCode.toLowerCase() === "twd") {
    return `NT$${Math.round(value).toLocaleString("zh-TW")}`
  }

  return new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: currencyCode.toUpperCase(),
  }).format(value)
}

function formatAddress(address?: OrderPlacedEmailAddress | null): string | null {
  if (!address) {
    return null
  }

  const name = [address.first_name, address.last_name].filter(Boolean).join(" ")
  const line = [
    address.postal_code,
    address.city,
    address.province,
    address.address_1,
    address.address_2,
  ]
    .filter(Boolean)
    .join(" ")

  return [name, line, address.phone].filter(Boolean).join(" ・ ")
}

export function orderPlacedEmail({
  order,
  trackOrderUrl,
  isCashOnDelivery,
  bankTransfer,
  preorderItemIds = [],
}: OrderPlacedEmailProps) {
  const items = order.items ?? []
  const preorderIds = new Set(preorderItemIds)
  const hasPreorder = items.some((item) => !!item.id && preorderIds.has(item.id))
  const customerName = [order.customer?.first_name, order.customer?.last_name]
    .filter(Boolean)
    .join(" ")
  const shippingAddressLine = formatAddress(order.shipping_address)
  const shippingMethodName = order.shipping_methods?.[0]?.name ?? null
  const orderCode = order.metadata?.order_code ?? order.display_id

  return (
    <Html>
      <Head />
      <Preview>{`訂單 #${orderCode} 已成立，感謝您在 Neverland 購物`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Text style={paragraph}>
            {customerName ? `${customerName}，您好！` : "您好！"}
            <br />
            感謝您的訂購，我們已經收到您的訂單，以下是明細：
          </Text>

          <Section style={orderInfoBox}>
            <Text style={orderInfoText}>
              訂單編號：<strong>#{orderCode}</strong>
            </Text>
            {shippingMethodName && (
              <Text style={orderInfoText}>貨運方式：{shippingMethodName}</Text>
            )}
            {isCashOnDelivery && (
              <Text style={orderInfoText}>
                付款方式：<strong>取貨付款</strong>
                ，請於超商取貨時向店員支付{" "}
                {formatAmount(order.total, order.currency_code)}
              </Text>
            )}
            {bankTransfer && (
              <Text style={orderInfoText}>
                付款方式：<strong>銀行轉帳</strong>（確認收到款項後出貨）
              </Text>
            )}
            {hasPreorder && (
              <Text style={orderInfoText}>
                出貨時間：訂單含預購商品，{PREORDER_SHIP_TEXT}，商品到齊後一起寄出。
              </Text>
            )}
            {shippingAddressLine && (
              <Text style={orderInfoText}>收件資訊：{shippingAddressLine}</Text>
            )}
          </Section>

          <Hr style={hr} />

          {items.map((item, index) => (
            <Section key={index} style={itemRow}>
              {item.thumbnail && (
                <Img
                  src={item.thumbnail}
                  width="64"
                  height="64"
                  alt={item.product_title ?? ""}
                  style={itemThumbnail}
                />
              )}
              <div style={itemDetails}>
                <Text style={itemTitle}>{item.product_title ?? "商品"}</Text>
                {item.variant_title && item.variant_title !== "Default variant" && (
                  <Text style={itemVariant}>{item.variant_title}</Text>
                )}
                {item.id && preorderIds.has(item.id) && (
                  <Text style={itemVariant}>預購・{PREORDER_SHIP_TEXT}</Text>
                )}
                <Text style={itemQuantity}>
                  數量：{item.quantity} × {formatAmount(item.unit_price, order.currency_code)}
                </Text>
              </div>
            </Section>
          ))}

          <Hr style={hr} />

          <Section>
            {order.subtotal !== undefined && (
              <Row label="小計" value={formatAmount(order.subtotal, order.currency_code)} />
            )}
            {Number(order.discount_total ?? 0) > 0 && (
              <Row
                label="折扣"
                value={`−${formatAmount(order.discount_total, order.currency_code)}`}
              />
            )}
            {order.shipping_total !== undefined && (
              <Row label="運費" value={formatAmount(order.shipping_total, order.currency_code)} />
            )}
            <Row
              label="總計"
              value={formatAmount(order.total, order.currency_code)}
              strong
            />
          </Section>

          <Hr style={hr} />

          {bankTransfer && (
            <>
              <Section style={orderInfoBox}>
                <Text style={orderInfoText}>
                  <strong>匯款資訊</strong>
                </Text>
                {bankTransfer.configured ? (
                  <>
                    <Text style={orderInfoText}>戶名：{bankTransfer.account_name}</Text>
                    <Text style={orderInfoText}>銀行：{bankTransfer.bank_name}</Text>
                    <Text style={orderInfoText}>帳號：{bankTransfer.account_number}</Text>
                  </>
                ) : (
                  <Text style={orderInfoText}>
                    匯款帳號將由客服另行通知，請留意信箱。
                  </Text>
                )}
                <Text style={orderInfoText}>
                  應匯金額：<strong>{formatAmount(order.total, order.currency_code)}</strong>
                </Text>
                <MultilineText text={bankTransfer.instructions} style={orderInfoText} />
              </Section>
              <MultilineText text={bankTransfer.notice} style={paragraph} />
              <Hr style={hr} />
            </>
          )}

          {trackOrderUrl && (
            <Button style={trackOrderButton} href={trackOrderUrl}>
              查詢訂單狀態
            </Button>
          )}

          <Text style={footer}>
            這封信由系統自動寄出。若對訂單有任何問題，歡迎直接回覆這封信與我們聯繫。
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

/** 把含換行的純文字轉成一行一個 <br /> */
function MultilineText({
  text,
  style,
}: {
  text: string
  style: React.CSSProperties
}) {
  const lines = text.split(/\r?\n/)
  return (
    <Text style={style}>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {i > 0 && <br />}
          {line}
        </React.Fragment>
      ))}
    </Text>
  )
}

function Row({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <table width="100%" cellPadding="0" cellSpacing="0" style={{ marginBottom: 4 }}>
      <tr>
        <td style={strong ? totalLabel : rowLabel}>{label}</td>
        <td style={strong ? totalValue : rowValue}>{value}</td>
      </tr>
    </table>
  )
}

const main = {
  backgroundColor: "#f6f6f6",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"PingFang TC","Microsoft JhengHei",sans-serif',
}

const container = {
  backgroundColor: "#ffffff",
  margin: "0 auto",
  padding: "32px 24px",
  maxWidth: "560px",
}

const h1 = {
  fontSize: "20px",
  fontWeight: 700,
  color: "#2c2c2c",
  margin: "0 0 24px",
}

const paragraph = {
  fontSize: "14px",
  lineHeight: "1.6",
  color: "#333333",
}

const orderInfoBox = {
  backgroundColor: "#f9f9f7",
  border: "1px solid #eaeaea",
  borderRadius: "6px",
  padding: "12px 16px",
  margin: "16px 0",
}

const orderInfoText = {
  fontSize: "13px",
  lineHeight: "1.6",
  color: "#555555",
  margin: "2px 0",
}

const hr = {
  borderColor: "#eaeaea",
  margin: "20px 0",
}

const trackOrderButton = {
  backgroundColor: "#2c2c2c",
  borderRadius: "6px",
  color: "#ffffff",
  fontSize: "14px",
  fontWeight: 700,
  textDecoration: "none",
  textAlign: "center" as const,
  display: "block",
  padding: "12px 20px",
  margin: "0 0 20px",
}

const itemRow = {
  display: "flex",
  marginBottom: "12px",
}

const itemThumbnail = {
  borderRadius: "4px",
  marginRight: "12px",
  objectFit: "cover" as const,
}

const itemDetails = {
  flex: 1,
}

const itemTitle = {
  fontSize: "14px",
  color: "#2c2c2c",
  margin: "0 0 2px",
}

const itemVariant = {
  fontSize: "12px",
  color: "#888888",
  margin: "0 0 2px",
}

const itemQuantity = {
  fontSize: "12px",
  color: "#666666",
  margin: 0,
}

const rowLabel = {
  fontSize: "13px",
  color: "#666666",
  textAlign: "left" as const,
}

const rowValue = {
  fontSize: "13px",
  color: "#333333",
  textAlign: "right" as const,
}

const totalLabel = {
  fontSize: "15px",
  fontWeight: 700,
  color: "#2c2c2c",
  textAlign: "left" as const,
  paddingTop: "8px",
}

const totalValue = {
  fontSize: "15px",
  fontWeight: 700,
  color: "#2c2c2c",
  textAlign: "right" as const,
  paddingTop: "8px",
}

const footer = {
  fontSize: "12px",
  lineHeight: "1.6",
  color: "#999999",
}

export default orderPlacedEmail
