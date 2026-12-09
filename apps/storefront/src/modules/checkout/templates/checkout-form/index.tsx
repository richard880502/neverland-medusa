import { retrieveCartFresh } from "@lib/data/cart"
import { listCartShippingOptionsWithMetadata } from "@lib/data/ecpay-logistics"
import { listCartPaymentMethods } from "@lib/data/payment"
import { cvsSubTypeOf } from "@lib/util/ecpay-cvs"
import { HttpTypes } from "@medusajs/types"
import Addresses from "@modules/checkout/components/addresses"
import Payment from "@modules/checkout/components/payment"
import Review from "@modules/checkout/components/review"
import Shipping from "@modules/checkout/components/shipping"

export default async function CheckoutForm({
  cart: cachedCart,
  customer,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
}) {
  if (!cachedCart) {
    return null
  }

  // 從綠界地圖返回後，門市資料是後端直接寫進 cart.metadata 的，
  // 前台快取不會失效，所以這裡改讀最新的購物車。
  const cart = (await retrieveCartFresh(cachedCart.id)) ?? cachedCart

  const shippingMethods = await listCartShippingOptionsWithMetadata(cart.id)
  const paymentMethods = await listCartPaymentMethods(cart.region?.id ?? "")

  if (!shippingMethods || !paymentMethods) {
    return null
  }

  const cvsAvailable = shippingMethods.some((o) => !!cvsSubTypeOf(o))

  return (
    <div className="w-full grid grid-cols-1 gap-y-8">
      <Addresses cart={cart} customer={customer} cvsAvailable={cvsAvailable} />

      <Shipping cart={cart} availableShippingMethods={shippingMethods} />

      <Payment cart={cart} availablePaymentMethods={paymentMethods} />

      <Review cart={cart} />
    </div>
  )
}
