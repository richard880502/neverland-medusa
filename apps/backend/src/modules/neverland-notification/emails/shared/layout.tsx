/**
 * 所有通知信共用的版面。每封信只寫自己的內容，外框、按鈕、商品列、頁尾都從
 * 這裡拿，改一個地方全部的信一起變。規則見 docs/customer-emails.md「版面」。
 *
 * 排版只用表格（Row／Column）：很多信箱軟體不支援 flex，左圖右文會變成上下疊。
 */

import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components"
import * as React from "react"

import { formatVariant } from "./format"
import * as styles from "./styles"

export const ORDER_FOOTER =
  "這封信由系統自動寄出。若對訂單有任何問題，歡迎直接回覆這封信與我們聯繫。"

export const ACCOUNT_FOOTER =
  "這封信由系統自動寄出。若對帳號有任何問題，歡迎直接回覆這封信與我們聯繫。"

interface EmailLayoutProps {
  /** 信箱列表上，主旨後面那一小段預覽文字 */
  preview: string
  title?: string
  footer: string
  children: React.ReactNode
}

export function EmailLayout({
  preview,
  title = "Neverland",
  footer,
  children,
}: EmailLayoutProps) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={styles.page}>
        <Container style={styles.container}>
          <Heading style={styles.heading}>{title}</Heading>
          {children}
          <Hr style={styles.divider} />
          <Text style={styles.footer}>{footer}</Text>
        </Container>
      </Body>
    </Html>
  )
}

export function Paragraph({ children }: { children: React.ReactNode }) {
  return <Text style={styles.paragraph}>{children}</Text>
}

/** 開頭的稱呼加第一句話 */
export function Greeting({
  name,
  children,
}: {
  name?: string | null
  children: React.ReactNode
}) {
  return (
    <Paragraph>
      {name ? `${name}，您好！` : "您好！"}
      <br />
      {children}
    </Paragraph>
  )
}

export function Divider() {
  return <Hr style={styles.divider} />
}

export function EmailButton({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) {
  return (
    <Button style={styles.button} href={href}>
      {children}
    </Button>
  )
}

/** 訂單相關的信都用這一顆。沒有網址（舊信補寄、訂單沒有 email）就不顯示。 */
export function TrackOrderButton({ url }: { url?: string | null }) {
  return url ? <EmailButton href={url}>查詢訂單狀態</EmailButton> : null
}

export function InfoBox({ children }: { children: React.ReactNode }) {
  return <Section style={styles.infoBox}>{children}</Section>
}

export function InfoLine({ children }: { children: React.ReactNode }) {
  return <Text style={styles.infoText}>{children}</Text>
}

interface ProductRowProps {
  title?: string | null
  variant?: string | null
  thumbnail?: string | null
  /** 款式下面的每一行：數量、預購說明、庫存等 */
  notes: string[]
}

/** 左圖右文的商品列 */
export function ProductRow({
  title,
  variant,
  thumbnail,
  notes,
}: ProductRowProps) {
  const lines = [formatVariant(variant), ...notes].filter(Boolean)

  return (
    <Row style={styles.productRow}>
      {thumbnail && (
        <Column style={styles.productImageCell}>
          <Img
            src={thumbnail}
            width="64"
            height="64"
            alt={title ?? ""}
            style={styles.productImage}
          />
        </Column>
      )}
      <Column style={styles.productTextCell}>
        <Text style={styles.productTitle}>{title ?? "商品"}</Text>
        {lines.map((line, index) => (
          <Text key={index} style={styles.productNote}>
            {line}
          </Text>
        ))}
      </Column>
    </Row>
  )
}
