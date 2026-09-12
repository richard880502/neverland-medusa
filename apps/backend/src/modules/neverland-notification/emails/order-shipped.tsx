/**
 * 「訂單已出貨」通知信——管理員在 Medusa 後台對某筆訂單按下「Create
 * shipment」時寄給客人。跟 order-placed.tsx（訂單成立時的訂單確認信）是
 * 完全不同的觸發時機，由 subscribers/shipment-created.ts 監聽 Medusa 內建
 * 的 `shipment.created` 事件觸發，見 workflows/send-order-shipped-email.ts
 * 的完整說明——包含「為什麼不能靠綠界物流狀態碼觸發」這件事的原因。
 *
 * 追蹤號碼是選填的：這個商店大部分出貨方式（郵局宅配、綠界物流 C2C）
 * 目前都沒有把追蹤號碼寫回 Medusa 的 fulfillment.labels，所以多數情況下
 * 這裡會是空的——版面設計成「有才顯示」，不會因為缺追蹤號碼而顯得像
 * 漏東西。
 */

import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components"
import * as React from "react"

interface OrderShippedEmailItem {
  product_title?: string | null
  variant_title?: string | null
  quantity: number | string
}

export interface OrderShippedEmailProps {
  orderCode: string | number
  customerName?: string | null
  items?: OrderShippedEmailItem[] | null
  trackingNumbers?: string[] | null
  trackOrderUrl?: string
}

export function orderShippedEmail({
  orderCode,
  customerName,
  items,
  trackingNumbers,
  trackOrderUrl,
}: OrderShippedEmailProps) {
  const itemList = items ?? []
  const numbers = (trackingNumbers ?? []).filter(Boolean)

  return (
    <Html>
      <Head />
      <Preview>{`訂單 #${orderCode} 已出貨`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Text style={paragraph}>
            {customerName ? `${customerName}，您好！` : "您好！"}
            <br />
            您的訂單已經出貨囉，商品正在配送途中。
          </Text>

          <Section style={orderInfoBox}>
            <Text style={orderInfoText}>
              訂單編號：<strong>#{orderCode}</strong>
            </Text>
            {numbers.length > 0 && (
              <Text style={orderInfoText}>
                追蹤號碼：{numbers.join("、")}
              </Text>
            )}
          </Section>

          {itemList.length > 0 && (
            <>
              <Hr style={hr} />
              {itemList.map((item, index) => (
                <Text key={index} style={itemLine}>
                  {item.product_title ?? "商品"}
                  {item.variant_title && item.variant_title !== "Default variant"
                    ? `（${item.variant_title}）`
                    : ""}{" "}
                  × {item.quantity}
                </Text>
              ))}
            </>
          )}

          {trackOrderUrl && (
            <>
              <Hr style={hr} />
              <Text style={paragraph}>
                想確認目前的配送狀態？
                <br />
                <Link href={trackOrderUrl} style={link}>
                  點此查詢訂單狀態
                </Link>
              </Text>
            </>
          )}
        </Container>
      </Body>
    </Html>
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
  color: "#555555",
  margin: "2px 0",
}

const itemLine = {
  fontSize: "13px",
  color: "#333333",
  margin: "4px 0",
}

const hr = {
  borderColor: "#eaeaea",
  margin: "20px 0",
}

const link = {
  color: "#2c2c2c",
  textDecoration: "underline",
}
