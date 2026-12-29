/**
 * 「請完成付款」通知信——訂單已成立但還在等 ATM／超商代碼／超商條碼的
 * 非同步付款完成時寄出（見 subscribers/order-placed.ts）。
 *
 * 不顯示「感謝購物」，改顯示繳費方式對應的虛擬帳號／繳費代碼／條碼與繳費期限，
 * 讓客人在關掉分頁之後還能找回繳費資訊。
 */

import { Section, Text } from "@react-email/components"
import * as React from "react"

import { formatAmount } from "../../../lib/format-amount"
import { formatName } from "./shared/format"
import {
  Divider,
  EmailLayout,
  Greeting,
  InfoBox,
  InfoLine,
  ORDER_FOOTER,
  TrackOrderButton,
} from "./shared/layout"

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
  /** 舊信補寄時沒有這個值，就不顯示按鈕 */
  trackOrderUrl?: string
}

function methodLabel(method: string): string {
  switch (method.toUpperCase()) {
    case "ATM":
      return " ATM 轉帳"
    case "CVS":
      return "超商代碼"
    case "BARCODE":
      return "超商條碼"
    default:
      return "您選擇的方式"
  }
}

export function awaitPaymentEmail({
  order,
  paymentInfo,
  trackOrderUrl,
}: AwaitPaymentEmailProps) {
  const customerName = formatName(order.customer)
  const orderCode = order.metadata?.order_code ?? order.display_id

  return (
    <EmailLayout
      preview={`訂單 #${orderCode} 已成立，請於期限內完成付款`}
      footer={`逾期未繳費，訂單將自動取消。${ORDER_FOOTER}`}
    >
      <Greeting name={customerName}>
        {`我們已經收到您的訂單，只差最後一步——請於期限內以${methodLabel(paymentInfo.method)}完成付款，訂單才會正式成立出貨。`}
      </Greeting>

      <InfoBox>
        <InfoLine>
          訂單編號：<strong>#{orderCode}</strong>
        </InfoLine>
        <InfoLine>
          應付金額：{formatAmount(order.total, order.currency_code)}
        </InfoLine>
      </InfoBox>

      <Divider />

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

      <TrackOrderButton url={trackOrderUrl} />
    </EmailLayout>
  )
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

export default awaitPaymentEmail
