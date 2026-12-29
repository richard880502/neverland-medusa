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

import * as React from "react"

import {
  EmailButton,
  EmailLayout,
  ORDER_FOOTER,
  Paragraph,
} from "./shared/layout"

export interface OrderTransferRequestEmailProps {
  orderCode: string
  acceptUrl: string
}

export function orderTransferRequestEmail({
  orderCode,
  acceptUrl,
}: OrderTransferRequestEmailProps) {
  return (
    <EmailLayout
      preview={`訂單 #${orderCode} 的認領請求`}
      footer={ORDER_FOOTER}
    >
      <Paragraph>
        有人想把訂單 <strong>#{orderCode}</strong> 移轉到一個 Neverland{" "}
        會員帳號名下。
      </Paragraph>

      <Paragraph>如果是您本人操作，請點擊下方按鈕確認：</Paragraph>

      <EmailButton href={acceptUrl}>確認移轉這筆訂單</EmailButton>

      <Paragraph>
        {"如果不是您本人操作，請忽略這封信——訂單不會有任何變動。"}
      </Paragraph>
    </EmailLayout>
  )
}

export default orderTransferRequestEmail
