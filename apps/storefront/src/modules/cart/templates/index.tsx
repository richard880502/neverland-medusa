import ItemsTemplate from "./items"
import Summary from "./summary"
import EmptyCartMessage from "../components/empty-cart-message"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { HttpTypes } from "@medusajs/types"

const CartTemplate = ({
  cart,
  customer,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
}) => {
  return (
    <div className="pt-[50px] pb-20">
      <div
        className="mx-auto w-full max-w-[1040px] px-5 small:px-0"
        data-testid="cart-container"
      >
        {cart?.items?.length ? (
          <div className="flex flex-col">
            {/* 訪客登入提示，單行顯示在表格上方 */}
            {!customer && (
              <p className="mb-4 text-[13px] text-ui-fg-subtle">
                已經有帳號了嗎？{" "}
                <LocalizedClientLink
                  href="/account"
                  className="text-[#4e3c2f] underline"
                >
                  登入
                </LocalizedClientLink>
              </p>
            )}
            <ItemsTemplate cart={cart} />
            {cart && cart.region && (
              <div className="mt-8 flex justify-end">
                <Summary cart={cart} />
              </div>
            )}
          </div>
        ) : (
          <div>
            <EmptyCartMessage />
          </div>
        )}
      </div>
    </div>
  )
}

export default CartTemplate
