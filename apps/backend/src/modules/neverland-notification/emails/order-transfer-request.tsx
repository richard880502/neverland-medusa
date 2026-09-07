/**
 * 「訂單認領確認」通知信——由 subscribers/order-transfer-requested.ts 監聽
 * Medusa 內建的 `order.transfer_requested` 事件觸發（該事件本身沒有內建
 * 寄信邏輯，見 workflows/send-order-transfer-request-email.ts 檔頭說明）。
 *
 * 寄給訂單「當初結帳用的 email」，不是提出認領要求的會員的 email——那個舊
 * 信箱現在是不是還是同一個人在用不一定，所以信件內容刻意不提出是誰、
 * 用什麼帳號要求認領，只講「有人想把這筆訂單移轉到一個 Neverland 會員帳號」，
 * 是本人就點擊確認，不是的話忽略即可。
 */

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Text,
} from "@react-email/components"
import * as React from "react"

export interface OrderTransferRequestEmailProps {
  orderCode: string
  acceptUrl: string
}

export function orderTransferRequestEmail({
  orderCode,
  acceptUrl,
}: OrderTransferRequestEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>{`訂單 #${orderCode} 的認領請求`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Text style={paragraph}>
            有人想把訂單 <strong>#{orderCode}</strong> 移轉到一個 Neverland
            會員帳號名下。
          </Text>

          <Text style={paragraph}>
            如果是您本人操作，請點擊下方按鈕確認：
          </Text>

          <Button style={button} href={acceptUrl}>
            確認移轉這筆訂單
          </Button>

          <Text style={paragraph}>
            如果不是您本人操作，請忽略這封信——訂單不會有任何變動。
          </Text>

          <Hr style={hr} />

          <Text style={footer}>
            這封信由系統自動寄出，若對訂單有任何問題，歡迎直接回覆這封信與我們聯繫。
          </Text>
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

const button = {
  backgroundColor: "#2c2c2c",
  borderRadius: "6px",
  color: "#ffffff",
  fontSize: "14px",
  fontWeight: 700,
  textDecoration: "none",
  textAlign: "center" as const,
  display: "block",
  padding: "12px 20px",
  margin: "20px 0",
}

const hr = {
  borderColor: "#eaeaea",
  margin: "20px 0",
}

const footer = {
  fontSize: "12px",
  lineHeight: "1.6",
  color: "#999999",
}

export default orderTransferRequestEmail
