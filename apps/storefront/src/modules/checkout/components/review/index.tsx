"use client"

import { Heading, Text, clx } from "@modules/common/components/ui"

import PaymentButton from "../payment-button"
import CheckoutGapNotice from "../checkout-gap-notice"
import { firstCheckoutGap } from "@lib/util/checkout-readiness"
import { useSearchParams } from "next/navigation"
import { HttpTypes } from "@medusajs/types"

const Review = ({ cart }: { cart: HttpTypes.StoreCart }) => {
  const searchParams = useSearchParams()

  const isOpen = searchParams.get("step") === "review"

  const paidByGiftcard = !!(
    (cart as unknown as Record<string, unknown>)?.gift_cards && ((cart as unknown as Record<string, unknown>)?.gift_cards as unknown[])?.length > 0 && cart?.total === 0
  )

  // 收件資料或運送方式還沒完成時也照樣顯示（停用的）按鈕，並在下方說明缺什麼
  const previousStepsCompleted = !!cart.payment_collection || paidByGiftcard

  return (
    <div className="bg-white">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className={clx(
            "flex flex-row text-3xl-regular gap-x-2 items-baseline text-ink",
            {
              "opacity-50 pointer-events-none select-none": !isOpen,
            }
          )}
        >
          確認訂單
        </Heading>
      </div>
      {isOpen && previousStepsCompleted && (
        <>
          <div className="flex items-start gap-x-1 w-full mb-6">
            <div className="w-full">
              <Text className="txt-medium-plus text-ui-fg-base mb-1">
                點擊「送出訂單」即表示您已閱讀並同意我們的服務條款、銷售條款與退換貨政策，並確認已閱讀 NEVERLAND 的隱私權政策。
              </Text>
            </div>
          </div>
          <PaymentButton cart={cart} data-testid="submit-order-button" />
          <CheckoutGapNotice
            gap={firstCheckoutGap(cart)}
            data-testid="checkout-gap-notice"
          />
        </>
      )}
    </div>
  )
}

export default Review
