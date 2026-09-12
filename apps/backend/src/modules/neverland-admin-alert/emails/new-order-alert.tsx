/**
 * 「有新訂單」內部通知信——寄給管理員自己看的，不是客人收的訂單確認信
 * （那是 neverland-notification/emails/order-placed.tsx，兩者完全獨立）。
 * 內容故意精簡：管理員只需要「有新訂單、多少錢、誰下的、連結點過去」，
 * 不需要客人收的那種完整品牌信件排版。
 */

import { Body, Container, Head, Heading, Html, Link, Preview, Section, Text } from "@react-email/components"
import * as React from "react"

interface NewOrderAlertItem {
  product_title?: string | null
  quantity: number | string
}

export interface NewOrderAlertProps {
  orderCode: string
  total: number | string
  currencyCode: string
  customerEmail?: string | null
  customerName?: string | null
  items?: NewOrderAlertItem[] | null
  adminOrderUrl: string
  isAwaitingPayment: boolean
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

export function newOrderAlertEmail({
  orderCode,
  total,
  currencyCode,
  customerEmail,
  customerName,
  items,
  adminOrderUrl,
  isAwaitingPayment,
}: NewOrderAlertProps) {
  const itemsSummary = (items ?? [])
    .map((item) => `${item.product_title ?? "商品"} x${item.quantity}`)
    .join("、")

  return (
    <Html>
      <Head />
      <Preview>{`新訂單 #${orderCode}（${formatAmount(total, currencyCode)}）`}</Preview>
      <Body style={{ fontFamily: "sans-serif", backgroundColor: "#f6f6f6", padding: "24px" }}>
        <Container style={{ backgroundColor: "#ffffff", padding: "24px", borderRadius: "8px" }}>
          <Heading style={{ fontSize: "18px" }}>
            {isAwaitingPayment ? "有新訂單（尚未付款）" : "有新訂單"}
          </Heading>
          <Section>
            <Text style={{ margin: "4px 0" }}>訂單編號：#{orderCode}</Text>
            <Text style={{ margin: "4px 0" }}>金額：{formatAmount(total, currencyCode)}</Text>
            <Text style={{ margin: "4px 0" }}>
              顧客：{customerName || "（未填姓名）"}
              {customerEmail ? `（${customerEmail}）` : ""}
            </Text>
            {itemsSummary && <Text style={{ margin: "4px 0" }}>商品：{itemsSummary}</Text>}
            {isAwaitingPayment && (
              <Text style={{ margin: "4px 0", color: "#b45309" }}>
                此訂單為 ATM／超商代碼／條碼取號，客人尚未實際付款。
              </Text>
            )}
          </Section>
          <Section style={{ marginTop: "16px" }}>
            <Link href={adminOrderUrl}>前往後台查看這筆訂單</Link>
          </Section>
        </Container>
      </Body>
    </Html>
  )
}
