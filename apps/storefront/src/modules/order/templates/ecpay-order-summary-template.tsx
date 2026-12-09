import type { EcpayOrderSummary } from "@lib/data/ecpay"
import { convertToLocale } from "@lib/util/money"
import { Heading, Text } from "@modules/common/components/ui"
import EcpayPaymentInfo from "@modules/order/components/ecpay-payment-info"
import Help from "@modules/order/components/help"

/**
 * Order confirmation for a customer who is not signed in (e.g. a guest coming
 * back from ECPay): the full order can't be read with the Store API, so this
 * renders the whitelisted summary the backend returns for a MerchantTradeNo.
 */
export default function EcpayOrderSummaryTemplate({
  ecpay,
}: {
  ecpay: EcpayOrderSummary
}) {
  const awaiting = ecpay.payment_status === "awaiting"

  return (
    <div className="py-6 min-h-[calc(100vh-64px)]">
      <div className="content-container flex flex-col justify-center items-center gap-y-10 max-w-4xl h-full w-full">
        <div
          className="flex flex-col gap-4 max-w-4xl h-full bg-white w-full py-10"
          data-testid="order-complete-container"
        >
          <Heading
            level="h1"
            className="flex flex-col gap-y-3 text-ink text-3xl mb-4"
          >
            <span>感謝您的訂購！</span>
            <span>{awaiting ? "訂單已成立，等待付款。" : "訂單已成立。"}</span>
          </Heading>
          {ecpay.email && (
            <Text>
              訂單確認信已寄送至{" "}
              <span className="font-semibold">{ecpay.email}</span>。
            </Text>
          )}
          <Text className="mt-2">
            訂購日期：{new Date(ecpay.created_at).toLocaleDateString("zh-TW")}
          </Text>
          <Text className="mt-2 text-ui-fg-interactive">
            訂單編號：<span data-testid="order-id">{ecpay.order_code}</span>
          </Text>

          <EcpayPaymentInfo ecpay={ecpay} />

          <Heading level="h2" className="text-3xl-regular text-ink mt-6">
            訂單明細
          </Heading>
          <ul className="flex flex-col gap-y-2">
            {ecpay.items.map((item, i) => (
              <li key={i} className="flex justify-between">
                <span>
                  {item.product_title}
                  {item.variant_title ? `（${item.variant_title}）` : ""} ×{" "}
                  {item.quantity}
                </span>
                <span>
                  {convertToLocale({
                    amount: item.unit_price * item.quantity,
                    currency_code: ecpay.currency_code,
                  })}
                </span>
              </li>
            ))}
          </ul>
          <Text className="font-semibold">
            總計：
            {convertToLocale({
              amount: ecpay.total,
              currency_code: ecpay.currency_code,
            })}
          </Text>
          <Help />
        </div>
      </div>
    </div>
  )
}
