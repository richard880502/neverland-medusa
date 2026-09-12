/**
 * 訂單詳情頁的「確認已於綠界手動退款」按鈕。
 *
 * 只在真的需要時才出現：這筆訂單有非信用卡（ATM／超商代碼／超商條碼）、
 * 已經請款、還沒取消、也還沒被確認過的付款。點下去**不會呼叫任何綠界
 * API**，只是告訴 Medusa「這筆錢管理員已經自己在綠界後台退給客人了」——
 * 按之前務必先真的完成那筆手動退款，這裡只是記錄，不是觸發。
 *
 * 按下之後，refundPayment() 才會放行讓 Medusa 的「Cancel order」真正完成
 * （見 ecpay-payment/service.ts 的說明）。訂單資料重新整理後，這個按鈕
 * 對應的付款就會從清單裡消失（因為 confirm-manual-refund 這個 API 已經
 * 把確認時間寫進 payment.data，符合下面的篩選條件就不會再出現）。
 */

import { useState } from "react"
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Alert, Button, Text } from "@medusajs/ui"
import { useQueryClient } from "@tanstack/react-query"
import type { AdminOrder, AdminPayment, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"

function needsManualRefundConfirmation(payment: AdminPayment): boolean {
  const data = (payment.data ?? {}) as Record<string, unknown>
  const paymentType = String(data.ecpay_payment_type ?? "")

  if (paymentType.startsWith("Credit")) {
    return false // 信用卡走真正的退款 API，不需要人工確認這一步
  }
  if (!payment.captured_at || payment.canceled_at) {
    return false // 還沒請款、或已經取消的付款，跟「需要退款」無關
  }
  if (data.ecpay_manual_refund_confirmed_at) {
    return false // 已經確認過
  }

  return true
}

const OrderConfirmManualRefundWidget = ({
  data: order,
}: DetailWidgetProps<AdminOrder>) => {
  const queryClient = useQueryClient()
  const [isConfirming, setIsConfirming] = useState(false)

  const payments = (order.payment_collections ?? []).flatMap(
    (pc) => pc.payments ?? []
  )
  const pendingPayments = payments.filter(needsManualRefundConfirmation)

  if (pendingPayments.length === 0) {
    return null
  }

  const handleConfirm = async () => {
    setIsConfirming(true)
    try {
      await sdk.client.fetch(`/admin/orders/${order.id}/confirm-manual-refund`, {
        method: "POST",
      })
      await queryClient.invalidateQueries({ queryKey: ["orders"] })
    } finally {
      setIsConfirming(false)
    }
  }

  return (
    <Alert variant="warning" className="mb-4">
      <Text size="small" weight="plus">
        這筆訂單的付款方式無法透過綠界線上 API 退款
      </Text>
      <Text size="small" className="mt-1">
        請先確認已經在綠界商家後台把錢實際退給客人，再按下方按鈕——這裡
        只是記錄「已手動退款」，不會呼叫任何 API、也不會自動退錢。確認後
        才能透過右上角選單的「Cancel order」完成這筆訂單的取消。
      </Text>
      <Button
        size="small"
        variant="secondary"
        className="mt-2"
        isLoading={isConfirming}
        onClick={handleConfirm}
      >
        確認已於綠界手動退款
      </Button>
    </Alert>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.before",
})

export default OrderConfirmManualRefundWidget
