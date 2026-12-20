"use client"
import { useActionState } from "react"
import { setTaiwanAddresses } from "@lib/data/cart"
import { isCvsAddress } from "@lib/util/taiwan-address"
import { CheckCircleSolid } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import Divider from "@modules/common/components/divider"
import { Heading, Text } from "@modules/common/components/ui"
import { recipientSaved } from "@lib/util/checkout-readiness"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import ErrorMessage from "../error-message"
import ShippingAddress from "../shipping-address"
import { SubmitButton } from "../submit-button"

const Addresses = ({
  cart,
  customer,
  cvsAvailable = false,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
  cvsAvailable?: boolean
}) => {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = searchParams.get("step") === "address"
  // 會員的購物車一開始就有 Email 和只有國家的地址，不能拿「有沒有地址」當作填過
  const saved = recipientSaved(cart)

  const handleEdit = () => {
    router.push(pathname + "?step=address")
  }

  const [message, formAction] = useActionState(setTaiwanAddresses, null)

  return (
    <div className="bg-white">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className="flex flex-row text-3xl-regular gap-x-2 items-baseline text-ink"
        >
          收件資料
          {!isOpen && saved && <CheckCircleSolid />}
        </Heading>
        {!isOpen && (
          <Text>
            <button
              onClick={handleEdit}
              className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
              data-testid="edit-address-button"
            >
              {saved ? "編輯" : "填寫"}
            </button>
          </Text>
        )}
      </div>
      {isOpen ? (
        <form action={formAction}>
          <div className="pb-8">
            <ShippingAddress
              customer={customer}
              cart={cart}
              cvsAvailable={cvsAvailable}
            />
            <SubmitButton className="mt-6" data-testid="submit-address-button">
              繼續前往運送方式
            </SubmitButton>
            <ErrorMessage error={message} data-testid="address-error-message" />
          </div>
        </form>
      ) : (
        <div>
          <div className="text-small-regular">
            {saved && cart && cart.shipping_address ? (
              <div className="flex items-start gap-x-8">
                <div className="flex items-start gap-x-1 w-full">
                  <div
                    className="flex flex-col w-1/2"
                    data-testid="shipping-address-summary"
                  >
                    <Text className="txt-medium-plus text-ui-fg-base mb-1">
                      收件資料
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.first_name}
                    </Text>
                    {isCvsAddress(cart.shipping_address) ? (
                      <Text className="txt-medium text-ui-fg-subtle">
                        超商取貨（免填住址）
                      </Text>
                    ) : (
                      <>
                        <Text className="txt-medium text-ui-fg-subtle">
                          {cart.shipping_address.postal_code}{" "}
                          {cart.shipping_address.province}
                          {cart.shipping_address.city}
                        </Text>
                        <Text className="txt-medium text-ui-fg-subtle">
                          {cart.shipping_address.address_1}
                        </Text>
                      </>
                    )}
                  </div>

                  <div
                    className="flex flex-col w-1/2"
                    data-testid="shipping-contact-summary"
                  >
                    <Text className="txt-medium-plus text-ui-fg-base mb-1">
                      聯絡資訊
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.phone}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.email}
                    </Text>
                  </div>
                </div>
              </div>
            ) : (
              <Text
                className="txt-medium text-rose-500"
                data-testid="shipping-address-missing"
              >
                還沒填寫收件人姓名和手機，請按「填寫」補上。
              </Text>
            )}
          </div>
        </div>
      )}
      <Divider className="mt-8" />
    </div>
  )
}

export default Addresses
