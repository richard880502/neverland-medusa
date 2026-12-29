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

import * as React from "react"

import {
  Divider,
  EmailLayout,
  Greeting,
  InfoBox,
  InfoLine,
  ORDER_FOOTER,
  ProductRow,
  TrackOrderButton,
} from "./shared/layout"

interface OrderShippedEmailItem {
  product_title?: string | null
  variant_title?: string | null
  quantity: number | string
  thumbnail?: string | null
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
    <EmailLayout preview={`訂單 #${orderCode} 已出貨`} footer={ORDER_FOOTER}>
      <Greeting name={customerName}>
        {"您的訂單已經出貨囉，商品正在配送途中。"}
      </Greeting>

      <InfoBox>
        <InfoLine>
          訂單編號：<strong>#{orderCode}</strong>
        </InfoLine>
        {numbers.length > 0 && (
          <InfoLine>追蹤號碼：{numbers.join("、")}</InfoLine>
        )}
      </InfoBox>

      {itemList.length > 0 && (
        <>
          <Divider />
          {itemList.map((item, index) => (
            <ProductRow
              key={index}
              title={item.product_title}
              variant={item.variant_title}
              thumbnail={item.thumbnail}
              notes={[`數量：${item.quantity}`]}
            />
          ))}
        </>
      )}

      <TrackOrderButton url={trackOrderUrl} />
    </EmailLayout>
  )
}

export default orderShippedEmail
