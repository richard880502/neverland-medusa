"use client"

import { Button } from "@modules/common/components/ui"

import CartTotals from "@modules/common/components/cart-totals"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { HttpTypes } from "@medusajs/types"

type SummaryProps = {
  cart: HttpTypes.StoreCart
}

function getCheckoutStep(cart: HttpTypes.StoreCart) {
  if (!cart?.shipping_address?.address_1 || !cart.email) {
    return "address"
  } else if (cart?.shipping_methods?.length === 0) {
    return "delivery"
  } else {
    return "payment"
  }
}

const Summary = ({ cart }: SummaryProps) => {
  const step = getCheckoutStep(cart)
  // 尚未選擇運費方式時顯示提示文字
  const hasShippingMethod = !!cart.shipping_methods?.length

  return (
    <div className="w-full small:w-1/2">
      <div className="border border-[#e6e6e6] bg-white">
        <div className="flex h-12 items-center justify-center bg-[#f7f7f7] text-[13px] font-semibold text-[#202020]">
          購物車總計
        </div>
        <div className="px-5 py-4">
          <CartTotals
            totals={cart}
            shippingNote={
              hasShippingMethod ? undefined : "於結帳時選擇宅配或超商取貨"
            }
            totalClassName="font-semibold text-[#4e3c2f]"
          />
        </div>
        <div className="px-5 pb-5">
          <LocalizedClientLink
            href={"/checkout?step=" + step}
            data-testid="checkout-button"
            className="block"
          >
            <Button className="w-full h-[43px]">前往結帳</Button>
          </LocalizedClientLink>
        </div>
      </div>
    </div>
  )
}

export default Summary
