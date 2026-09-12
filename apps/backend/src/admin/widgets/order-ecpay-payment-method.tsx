/**
 * 訂單詳情頁顯示這筆訂單實際的付款方式，以及能不能透過 Medusa 的
 * 「Cancel order」自動退款。
 *
 * 背景：管理員在決定要不要按下取消訂單之前，需要先知道這筆付款是不是
 * 信用卡——只有信用卡能自動退款（真的呼叫綠界 DoAction），其餘（ATM／
 * 超商代碼／超商條碼）按下去會直接失敗，需要先手動退款、按過
 * 「確認已於綠界手動退款」才能取消（見 order-confirm-manual-refund.tsx／
 * ecpay-payment/service.ts 的 refundPayment()）。這個 widget 純顯示，
 * 不管有沒有正在走取消流程都會出現，讓管理員在按取消之前就先知道。
 *
 * `ecpay_payment_type` 的真實回傳格式已用 ecpay 官方 Skill 的
 * 「附錄／回覆付款方式一覽表」（web_fetch developers.ecpay.com.tw/5686.md）
 * 核對過，一律是 `<方式>_<通路>` 這種格式（例：`Credit_CreditCard`、
 * `ATM_BOT`、`CVS_FAMILY`、`BARCODE_BARCODE`），所以用前綴判斷是安全的，
 * 不會漏判也不會誤判。
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import type { AdminOrder, AdminPayment, DetailWidgetProps } from "@medusajs/types"

type RefundSupport = "auto" | "manual"

function describePaymentType(paymentType: string): {
  label: string
  refundSupport: RefundSupport
} {
  if (paymentType.startsWith("Credit")) {
    return { label: "信用卡", refundSupport: "auto" }
  }
  if (paymentType.startsWith("ATM")) {
    return { label: "ATM 虛擬帳號", refundSupport: "manual" }
  }
  if (paymentType.startsWith("CVS")) {
    return { label: "超商代碼", refundSupport: "manual" }
  }
  if (paymentType.startsWith("BARCODE")) {
    return { label: "超商條碼", refundSupport: "manual" }
  }
  return { label: paymentType || "未知", refundSupport: "manual" }
}

const OrderEcpayPaymentMethodWidget = ({
  data: order,
}: DetailWidgetProps<AdminOrder>) => {
  const payments = (order.payment_collections ?? []).flatMap(
    (pc) => pc.payments ?? []
  ) as AdminPayment[]

  if (payments.length === 0) {
    return null
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">綠界付款方式</Heading>
      </div>

      <div className="px-6 py-4 flex flex-col gap-y-3">
        {payments.map((payment) => {
          const paymentData = (payment.data ?? {}) as Record<string, unknown>
          const rawType = String(paymentData.ecpay_payment_type ?? "")

          if (!rawType) {
            return null // 不是綠界的付款（或還沒有付款結果），不需要顯示
          }

          const { label, refundSupport } = describePaymentType(rawType)

          return (
            <div key={payment.id} className="flex items-center justify-between">
              <Text size="small" className="text-ui-fg-subtle">
                付款方式
              </Text>
              <div className="flex items-center gap-x-2">
                <Text size="small" weight="plus">
                  {label}
                </Text>
                {refundSupport === "auto" ? (
                  <Badge color="green" size="2xsmall">
                    可自動退款
                  </Badge>
                ) : (
                  <Badge color="orange" size="2xsmall">
                    需人工退款
                  </Badge>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.before",
})

export default OrderEcpayPaymentMethodWidget
