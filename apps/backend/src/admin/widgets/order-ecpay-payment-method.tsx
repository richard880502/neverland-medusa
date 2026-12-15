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
 *
 * 2026-12-15：付款方式的名稱判斷、退款方式（自動／人工）與代收資料的
 * 格式化全部抽到 ../lib/order-payment-display，讓這套規則可以被單元測試；
 * 它並不是跟客人查詢頁共用的，這裡也不再自己複製一份前綴判斷。同時修掉
 * 一個一直存在的問題：之前只要付款沒有 `ecpay_payment_type`（貨到付款、
 * 銀行轉帳這類不是走綠界線上付款的），那筆付款的列就會被跳過，整個區塊
 * 只剩標題、內文是空的，管理員連「這筆訂單到底怎麼收錢、能不能自動退款」
 * 都看不到；現在每一筆付款都一定有一列，已取消的付款則改顯示「已取消」。
 *
 * 另外補上貨到付款（超商取貨付款）的代收／撥款資料。綠界的撥款日期只有
 * 在客人實際取貨之後才會出現，而且它從來不會寫進 ecpay_logistics_status_log，
 * 所以這個欄位無法從資料庫或既有欄位組合出來，只能即時打
 * GET /admin/ecpay-logistics/orders/collection 查（為什麼要即時查，見那條
 * route 的說明）；查詢失敗、代收金額跟訂單金額對不上時用紅色提示，避免
 * 管理員照著錯的金額去對帳。
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import type {
  AdminOrder,
  AdminPayment,
  DetailWidgetProps,
} from "@medusajs/types"

import { sdk } from "../lib/sdk"
import {
  COD_PROVIDER_ID,
  describeAllocation,
  describePayment,
  formatTwd,
  type CollectionInfo,
} from "../lib/order-payment-display"

/** 貨到付款的代收／撥款資料，只能即時查綠界，見檔案開頭的說明 */
const CodCollectionRows = ({
  orderId,
  amount,
}: {
  orderId: string
  amount: number
}) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["ecpay-cod-collection", orderId],
    queryFn: () =>
      sdk.client.fetch<{
        collection: CollectionInfo | null
        message: string | null
      }>("/admin/ecpay-logistics/orders/collection", {
        query: { order_id: orderId },
      }),
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const collection = data?.collection ?? null
  const payoutLabel = isLoading
    ? "查詢中…"
    : isError
      ? "查詢失敗，請稍後再試"
      : collection
        ? describeAllocation(collection)
        : (data?.message ?? "")
  const payoutWarning =
    isError ||
    collection?.state === "none" ||
    Boolean(collection && collection.amount !== amount)

  return (
    <div className="flex flex-col gap-y-2">
      {collection && collection.state !== "none" && (
        <div className="flex items-center justify-between">
          <Text size="small" className="text-ui-fg-subtle">
            代收金額
          </Text>
          <Text size="small" weight="plus">
            {formatTwd(collection.amount)}
          </Text>
        </div>
      )}
      <div className="flex items-center justify-between">
        <Text size="small" className="text-ui-fg-subtle">
          綠界撥款
        </Text>
        <Text
          size="small"
          weight="plus"
          className={payoutWarning ? "text-ui-fg-error" : undefined}
        >
          {payoutLabel}
        </Text>
      </div>
      {collection &&
        collection.state !== "none" &&
        collection.amount !== amount && (
          <Text size="small" className="text-ui-fg-error">
            {`代收金額跟訂單金額 ${formatTwd(amount)} 不一致，請到綠界後台確認`}
          </Text>
        )}
      {collection && collection.chargeFee !== null && (
        <div className="flex items-center justify-between">
          <Text size="small" className="text-ui-fg-subtle">
            代收手續費
          </Text>
          <Text size="small" weight="plus">
            {formatTwd(collection.chargeFee)}
          </Text>
        </div>
      )}
    </div>
  )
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
        <Heading level="h2">付款方式</Heading>
      </div>

      <div className="px-6 py-4 flex flex-col gap-y-3">
        {payments.map((payment) => {
          const { label, refundSupport, note } = describePayment({
            provider_id: payment.provider_id,
            data: payment.data as Record<string, unknown> | undefined,
            captured_at: payment.captured_at,
          })
          const amount = Number(payment.amount)

          return (
            <div key={payment.id} className="flex flex-col gap-y-2">
              <div className="flex items-center justify-between">
                <Text size="small" className="text-ui-fg-subtle">
                  付款方式
                </Text>
                <div className="flex items-center gap-x-2">
                  <Text size="small" weight="plus">
                    {label}
                  </Text>
                  {payment.canceled_at ? (
                    <Badge color="grey" size="2xsmall">
                      已取消
                    </Badge>
                  ) : refundSupport === "auto" ? (
                    <Badge color="green" size="2xsmall">
                      可自動退款
                    </Badge>
                  ) : refundSupport === "manual" ? (
                    <Badge color="orange" size="2xsmall">
                      需人工退款
                    </Badge>
                  ) : null}
                </div>
              </div>

              {note && (
                <div className="flex items-center justify-between">
                  <Text size="small" className="text-ui-fg-subtle">
                    收款狀態
                  </Text>
                  <Text size="small" weight="plus">
                    {note}
                  </Text>
                </div>
              )}

              {payment.provider_id === COD_PROVIDER_ID && (
                <CodCollectionRows orderId={order.id} amount={amount} />
              )}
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
