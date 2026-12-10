import { Heading } from "@modules/common/components/ui"
import { cookies as nextCookies } from "next/headers"

import CartTotals from "@modules/common/components/cart-totals"
import Help from "@modules/order/components/help"
import Items from "@modules/order/components/items"
import OnboardingCta from "@modules/order/components/onboarding-cta"
import OrderDetails from "@modules/order/components/order-details"
import ShippingDetails from "@modules/order/components/shipping-details"
import PaymentDetails from "@modules/order/components/payment-details"
import BankTransferInfo from "@modules/order/components/bank-transfer-info"
import EcpayPaymentInfo from "@modules/order/components/ecpay-payment-info"
import type { EcpayOrderSummary } from "@lib/data/ecpay"
import { HttpTypes } from "@medusajs/types"
import TrackPurchase from "@modules/tracking/components/track-purchase"
import { orderToPurchaseData } from "@lib/tracking/items"

type OrderCompletedTemplateProps = {
  order: HttpTypes.StoreOrder
  /** ECPay summary (payment number for ATM / CVS / barcode), when available */
  ecpay?: EcpayOrderSummary | null
}

export default async function OrderCompletedTemplate({
  order,
  ecpay,
}: OrderCompletedTemplateProps) {
  const cookies = await nextCookies()

  const isOnboarding = cookies.get("_medusa_onboarding")?.value === "true"

  return (
    <div className="py-6 min-h-[calc(100vh-64px)]">
      <div className="content-container flex flex-col justify-center items-center gap-y-10 max-w-4xl h-full w-full">
        <TrackPurchase data={orderToPurchaseData(order)} />
        {isOnboarding && <OnboardingCta orderId={order.id} />}
        <div
          className="flex flex-col gap-4 max-w-4xl h-full bg-white w-full py-10"
          data-testid="order-complete-container"
        >
          <Heading
            level="h1"
            className="flex flex-col gap-y-3 text-ink text-3xl mb-4"
          >
            <span>感謝您的訂購！</span>
            <span>
              {ecpay?.payment_status === "awaiting"
                ? "訂單已成立，等待付款。"
                : "訂單已成立。"}
            </span>
          </Heading>
          <OrderDetails order={order} />
          {ecpay && <EcpayPaymentInfo ecpay={ecpay} />}
          <BankTransferInfo order={order} />
          <Heading level="h2" className="flex flex-row text-3xl-regular text-ink">
            訂單摘要
          </Heading>
          <Items order={order} />
          <CartTotals totals={order} />
          <ShippingDetails order={order} />
          <PaymentDetails order={order} />
          <Help />
        </div>
      </div>
    </div>
  )
}
