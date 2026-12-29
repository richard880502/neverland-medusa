/**
 * 訂單成立確認信的內容模板。
 *
 * 用 React Email 元件寫，讓 provider（service.ts）可以直接把這個元件的
 * render 結果當成信件 HTML 送出——不用自己拼字串組 HTML。
 *
 * 金額格式化沿用「NT$ + 千分位、無小數」慣例；非 TWD 幣別留一個保守的
 * fallback（含小數位）。
 */

import * as React from "react"

import { formatAmount } from "../../../lib/format-amount"
import { PREORDER_SHIP_TEXT } from "../../../lib/preorder"
import { type EmailAddress, formatAddress, formatName } from "./shared/format"
import {
  Divider,
  EmailLayout,
  Greeting,
  InfoBox,
  InfoLine,
  ORDER_FOOTER,
  Paragraph,
  ProductRow,
  TrackOrderButton,
} from "./shared/layout"

interface OrderPlacedEmailItem {
  id?: string | null
  product_title?: string | null
  variant_title?: string | null
  quantity: number | string
  unit_price: number | string
  thumbnail?: string | null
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
  shipping_address?: EmailAddress | null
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

export function orderPlacedEmail({
  order,
  trackOrderUrl,
  isCashOnDelivery,
  bankTransfer,
  preorderItemIds = [],
}: OrderPlacedEmailProps) {
  const items = order.items ?? []
  const preorderIds = new Set(preorderItemIds)
  const hasPreorder = items.some(
    (item) => !!item.id && preorderIds.has(item.id)
  )
  const customerName = formatName(order.customer)
  const shippingAddressLine = formatAddress(order.shipping_address)
  const shippingMethodName = order.shipping_methods?.[0]?.name ?? null
  const orderCode = order.metadata?.order_code ?? order.display_id

  return (
    <EmailLayout
      preview={`訂單 #${orderCode} 已成立，感謝您在 Neverland 購物`}
      footer={ORDER_FOOTER}
    >
      <Greeting name={customerName}>
        {"感謝您的訂購，我們已經收到您的訂單，以下是明細："}
      </Greeting>

      <InfoBox>
        <InfoLine>
          訂單編號：<strong>#{orderCode}</strong>
        </InfoLine>
        {shippingMethodName && (
          <InfoLine>貨運方式：{shippingMethodName}</InfoLine>
        )}
        {isCashOnDelivery && (
          <InfoLine>
            付款方式：<strong>取貨付款</strong>
            {"，請於超商取貨時向店員支付 "}
            {formatAmount(order.total, order.currency_code)}
          </InfoLine>
        )}
        {bankTransfer && (
          <InfoLine>
            付款方式：<strong>銀行轉帳</strong>（確認收到款項後出貨）
          </InfoLine>
        )}
        {hasPreorder && (
          <InfoLine>
            {`出貨時間：訂單含預購商品，${PREORDER_SHIP_TEXT}，商品到齊後一起寄出。`}
          </InfoLine>
        )}
        {shippingAddressLine && (
          <InfoLine>收件資訊：{shippingAddressLine}</InfoLine>
        )}
      </InfoBox>

      <Divider />

      {items.map((item, index) => (
        <ProductRow
          key={index}
          title={item.product_title}
          variant={item.variant_title}
          thumbnail={item.thumbnail}
          notes={[
            ...(item.id && preorderIds.has(item.id)
              ? [`預購・${PREORDER_SHIP_TEXT}`]
              : []),
            `數量：${item.quantity} × ${formatAmount(
              item.unit_price,
              order.currency_code
            )}`,
          ]}
        />
      ))}

      <Divider />

      <div>
        {order.subtotal !== undefined && (
          <TotalRow
            label="小計"
            value={formatAmount(order.subtotal, order.currency_code)}
          />
        )}
        {Number(order.discount_total ?? 0) > 0 && (
          <TotalRow
            label="折扣"
            value={`−${formatAmount(order.discount_total, order.currency_code)}`}
          />
        )}
        {order.shipping_total !== undefined && (
          <TotalRow
            label="運費"
            value={formatAmount(order.shipping_total, order.currency_code)}
          />
        )}
        <TotalRow
          label="總計"
          value={formatAmount(order.total, order.currency_code)}
          strong
        />
      </div>

      {bankTransfer && (
        <>
          <Divider />
          <InfoBox>
            <InfoLine>
              <strong>匯款資訊</strong>
            </InfoLine>
            {bankTransfer.configured ? (
              <>
                <InfoLine>戶名：{bankTransfer.account_name}</InfoLine>
                <InfoLine>銀行：{bankTransfer.bank_name}</InfoLine>
                <InfoLine>帳號：{bankTransfer.account_number}</InfoLine>
              </>
            ) : (
              <InfoLine>匯款帳號將由客服另行通知，請留意信箱。</InfoLine>
            )}
            <InfoLine>
              應匯金額：
              <strong>{formatAmount(order.total, order.currency_code)}</strong>
            </InfoLine>
            <InfoLine>
              <MultilineText text={bankTransfer.instructions} />
            </InfoLine>
          </InfoBox>
          <Paragraph>
            <MultilineText text={bankTransfer.notice} />
          </Paragraph>
        </>
      )}

      <TrackOrderButton url={trackOrderUrl} />
    </EmailLayout>
  )
}

/** 把含換行的純文字轉成一行一個 <br /> */
function MultilineText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/)
  return (
    <>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {i > 0 && <br />}
          {line}
        </React.Fragment>
      ))}
    </>
  )
}

function TotalRow({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <table
      width="100%"
      cellPadding="0"
      cellSpacing="0"
      style={{ marginBottom: 4 }}
    >
      <tr>
        <td style={strong ? totalLabel : rowLabel}>{label}</td>
        <td style={strong ? totalValue : rowValue}>{value}</td>
      </tr>
    </table>
  )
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

export default orderPlacedEmail
