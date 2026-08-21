/**
 * 「請完成付款」通知信——訂單已成立但還在等 ATM／超商代碼／超商條碼的
 * 非同步付款完成時寄出（見 subscribers/order-placed.ts）。
 *
 * 跟 order-placed.tsx 是同一套排版風格，差別只在：不顯示「感謝購物」，
 * 改顯示繳費方式對應的虛擬帳號／繳費代碼／條碼與繳費期限——這些資訊
 * 跟 WordPress 結帳完成頁顯示的是同一份資料（`data.ecpay_payment_info`），
 * 只是多一個管道讓客人在關掉分頁之後還能找回繳費資訊。
 */

import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components"
import * as React from "react"

interface AwaitPaymentInfo {
  method: string
  bank_code?: string
  v_account?: string
  payment_no?: string
  barcode_1?: string
  barcode_2?: string
  barcode_3?: string
  expire_date?: string
}

export interface AwaitPaymentEmailProps {
  order: {
    display_id: number | string
    metadata?: { order_code?: string | null } | null
    email?: string | null
    currency_code: string
    total: number | string
    customer?: { first_name?: string | null; last_name?: string | null } | null
  }
  paymentInfo: AwaitPaymentInfo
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

function methodLabel(method: string): string {
  switch (method.toUpperCase()) {
    case "ATM":
      return "ATM 轉帳"
    case "CVS":
      return "超商代碼繳費"
    case "BARCODE":
      return "超商條碼繳費"
    default:
      return "非同步付款"
  }
}

export function awaitPaymentEmail({ order, paymentInfo }: AwaitPaymentEmailProps) {
  const customerName = [order.customer?.first_name, order.customer?.last_name]
    .filter(Boolean)
    .join(" ")
  const orderCode = order.metadata?.order_code ?? order.display_id

  return (
    <Html>
      <Head />
      <Preview>{`訂單 #${orderCode} 已成立，請於期限內完成付款`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Neverland</Heading>

          <Text style={paragraph}>
            {customerName ? `${customerName}，您好！` : "您好！"}
            <br />
            我們已經收到您的訂單，只差最後一步——請於期限內完成
            {methodLabel(paymentInfo.method)}，訂單才會正式成立出貨。
          </Text>

          <Section style={orderInfoBox}>
            <Text style={orderInfoText}>
              訂單編號：<strong>#{orderCode}</strong>
            </Text>
            <Text style={orderInfoText}>
              應付金額：{formatAmount(order.total, order.currency_code)}
            </Text>
          </Section>

          <Hr style={hr} />

          <Section style={payBox}>
            {paymentInfo.method.toUpperCase() === "ATM" && (
              <>
                <Text style={payLine}>
                  銀行代碼：<strong>{paymentInfo.bank_code ?? "-"}</strong>
                </Text>
                <Text style={payLine}>
                  轉帳帳號：<strong>{paymentInfo.v_account ?? "-"}</strong>
                </Text>
              </>
            )}
            {paymentInfo.method.toUpperCase() === "CVS" && (
              <Text style={payLine}>
                繳費代碼：<strong>{paymentInfo.payment_no ?? "-"}</strong>
              </Text>
            )}
            {paymentInfo.method.toUpperCase() === "BARCODE" && (
              <>
                <Text style={payLine}>
                  條碼一：<strong>{paymentInfo.barcode_1 ?? "-"}</strong>
                </Text>
                <Text style={payLine}>
                  條碼二：<strong>{paymentInfo.barcode_2 ?? "-"}</strong>
                </Text>
                <Text style={payLine}>
                  條碼三：<strong>{paymentInfo.barcode_3 ?? "-"}</strong>
                </Text>
              </>
            )}
            {paymentInfo.expire_date && (
              <Text style={payLine}>
                繳費期限：<strong>{paymentInfo.expire_date}</strong>
              </Text>
            )}
          </Section>

          <Hr style={hr} />

          <Text style={footer}>
            逾期未繳費，訂單將自動取消。這封信由系統自動寄出，若對訂單有任何問題，
            歡迎直接回覆這封信與我們聯繫。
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

const payBox = {
  backgroundColor: "#fff8e6",
  border: "1px solid #f0deab",
  borderRadius: "6px",
  padding: "12px 16px",
  margin: "16px 0",
}

const payLine = {
  fontSize: "14px",
  lineHeight: "1.8",
  color: "#5c4a1a",
  margin: "2px 0",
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

export default awaitPaymentEmail
