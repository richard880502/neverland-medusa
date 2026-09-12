/**
 * 訂單詳情頁最上方的提醒：顧客在「我的訂單」頁提出過取消請求。
 *
 * 純顯示用途，這個 widget 本身不執行任何動作——管理員看到之後要親自
 * 判斷是否同意，同意就直接用 Medusa 原生的「Cancel order」操作（訂單頁
 * 右上角選單），那個動作本身就是「確認取消」，執行時會自動嘗試信用卡
 * 退款（見 ecpay-payment/service.ts 的 refundPayment()）。這裡刻意不做
 * 一個「確認取消」按鈕去重新發明 Medusa 已經有的取消流程（複製一份會有
 * 兩條路徑都能觸發取消的風險，見 request-order-cancellation.ts 的說明）。
 *
 * 非信用卡付款（ATM／超商代碼／超商條碼）沒有線上退款 API，直接按
 * 「Cancel order」會失敗——這種情況見 order-confirm-manual-refund.tsx，
 * 那個 widget 會在同一頁另外出現，引導管理員先在綠界後台手動退款、
 * 回來按「確認已於綠界手動退款」，之後「Cancel order」才會成功。
 *
 * 訂單一旦真的被取消，`order.status` 會變成 "canceled"，這個提醒就不再
 * 顯示——不需要另外清除 metadata 旗標。
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Alert, Text } from "@medusajs/ui"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/types"

const OrderCancellationRequestWidget = ({
  data: order,
}: DetailWidgetProps<AdminOrder>) => {
  const requestedAt = order.metadata?.cancellation_requested_at as
    | string
    | undefined
  const reason = order.metadata?.cancellation_requested_reason as
    | string
    | null
    | undefined

  if (!requestedAt || order.status === "canceled") {
    return null
  }

  const formattedTime = new Date(requestedAt).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
  })

  return (
    <Alert variant="warning" className="mb-4">
      <Text size="small" weight="plus">
        顧客於 {formattedTime} 要求取消這筆訂單
      </Text>
      <Text size="small" className="mt-1">
        {reason ? `原因：${reason}` : "顧客未附上原因。"}
      </Text>
      <Text size="small" className="text-ui-fg-subtle mt-1">
        請自行判斷是否同意。同意的話請用右上角選單的「Cancel order」執行
        取消——若為信用卡付款，取消時會自動嘗試退款；其餘付款方式請見本頁
        另一則提醒（若有出現），需先於綠界後台手動退款並確認過才能取消。
      </Text>
    </Alert>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.before",
})

export default OrderCancellationRequestWidget
