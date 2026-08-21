/**
 * 庫存警示信（低庫存示警／售完通知共用一份模板)。
 *
 * 兩層通知共用同一份版面，只有標題語氣跟顏色不同——內容本身（商品、目前
 * 庫存、後台連結)完全一樣，拆成兩個檔案只會是重複貼上同一份 markup。
 *
 * 沿用 order-placed.tsx 的視覺風格（字體、色票、Section/Hr 排版慣例)，
 * 讓管理員收到的兩種信看起來像同一個系統寄出的,不是兩套不一致的東西。
 */

import { Body, Container, Head, Heading, Hr, Html, Img, Link, Preview, Section, Text } from "@react-email/components"
import * as React from "react"

export interface StockAlertEmailProps {
  level: "low" | "out"
  product: {
    title: string
    variant_title?: string | null
    thumbnail?: string | null
  }
  available_quantity: number
  threshold: number
  admin_url?: string | null
}

export function stockAlertEmail({
  level,
  product,
  available_quantity,
  threshold,
  admin_url,
}: StockAlertEmailProps) {
  const isOut = level === "out"
  const variantLabel =
    product.variant_title && product.variant_title !== "Default variant"
      ? `（${product.variant_title}）`
      : ""
  const productLabel = `${product.title}${variantLabel}`

  return (
    <Html>
      <Head />
      <Preview>
        {isOut ? `售完通知：${productLabel}` : `低庫存示警：${productLabel}`}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Section style={isOut ? outBox : lowBox}>
            <Text style={badge}>{isOut ? "售完通知" : "低庫存示警"}</Text>
            <Text style={paragraph}>
              {isOut
                ? "以下商品目前庫存已經是 0，客人在前台已經無法購買，請儘快補貨或視情況下架。"
                : `以下商品庫存已經降到 ${threshold} 件（含）以下，建議提早安排補貨，避免真的賣到缺貨。`}
            </Text>
          </Section>

          <Hr style={hr} />

          <Section style={itemRow}>
            {product.thumbnail && (
              <Img
                src={product.thumbnail}
                width="64"
                height="64"
                alt={product.title}
                style={itemThumbnail}
              />
            )}
            <div style={itemDetails}>
              <Text style={itemTitle}>{productLabel}</Text>
              <Text style={itemQuantity}>目前庫存：{available_quantity} 件</Text>
            </div>
          </Section>

          <Hr style={hr} />

          {admin_url && (
            <Text style={paragraph}>
              到後台調整這個商品的庫存：
              <br />
              <Link href={admin_url} style={link}>
                {admin_url}
              </Link>
            </Text>
          )}

          <Text style={footer}>這封信由系統自動寄出，庫存數字變動時會再次評估是否需要通知。</Text>
        </Container>
      </Body>
    </Html>
  )
}

const main = {
  backgroundColor: "#f6f6f6",
  fontFamily: '-apple-system,BlinkMacSystemFont,"PingFang TC","Microsoft JhengHei",sans-serif',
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

const badge = {
  fontSize: "13px",
  fontWeight: 700,
  margin: "0 0 8px",
}

const lowBox = {
  backgroundColor: "#fff8e6",
  border: "1px solid #f3ddaa",
  borderRadius: "6px",
  padding: "12px 16px",
  margin: "16px 0",
  color: "#8a6116",
}

const outBox = {
  backgroundColor: "#fdecec",
  border: "1px solid #f3b8b8",
  borderRadius: "6px",
  padding: "12px 16px",
  margin: "16px 0",
  color: "#a12b2b",
}

const hr = {
  borderColor: "#eaeaea",
  margin: "20px 0",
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

const itemQuantity = {
  fontSize: "13px",
  color: "#555555",
  margin: 0,
}

const link = {
  color: "#2c6ecb",
  fontSize: "13px",
}

const footer = {
  fontSize: "12px",
  lineHeight: "1.6",
  color: "#999999",
}

export default stockAlertEmail
