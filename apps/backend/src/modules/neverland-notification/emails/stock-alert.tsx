/**
 * 庫存警示信（低庫存示警／售完通知共用一份模板)。
 *
 * 兩層通知共用同一份版面，只有標題語氣跟顏色不同——內容本身（商品、目前
 * 庫存、後台連結)完全一樣，拆成兩個檔案只會是重複貼上同一份 markup。
 *
 * 讓管理員收到的兩種信看起來像同一個系統寄出的,不是兩套不一致的東西。
 */

import { Section, Text } from "@react-email/components"
import * as React from "react"

import {
  Divider,
  EmailButton,
  EmailLayout,
  Paragraph,
  ProductRow,
} from "./shared/layout"
import { formatVariant } from "./shared/format"
import { formatAmount } from "../../../lib/format-amount"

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
  const variant = formatVariant(product.variant_title)
  const variantLabel = variant ? `（${variant}）` : ""
  const productLabel = `${product.title}${variantLabel}`

  return (
    <EmailLayout
      preview={
        isOut ? `售完通知：${productLabel}` : `低庫存示警：${productLabel}`
      }
      footer={"這封信由系統自動寄出，庫存數字變動時會再次評估是否需要通知。"}
    >
      <Section style={isOut ? outBox : lowBox}>
        <Text style={badge}>{isOut ? "售完通知" : "低庫存示警"}</Text>
        <Paragraph>
          {isOut
            ? "以下商品目前庫存已經是 0，客人在前台已經無法購買，請儘快補貨或視情況下架。"
            : `以下商品庫存已經降到 ${threshold} 件（含）以下，建議提早安排補貨，避免真的賣到缺貨。`}
        </Paragraph>
      </Section>

      <Divider />

      <ProductRow
        title={product.title}
        variant={product.variant_title}
        thumbnail={product.thumbnail}
        notes={[`目前庫存：${available_quantity} 件`]}
      />

      {admin_url && <EmailButton href={admin_url}>到後台調整庫存</EmailButton>}
    </EmailLayout>
  )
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

export default stockAlertEmail
