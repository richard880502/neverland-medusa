import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"
import SectionHeading from "@modules/common/components/section-heading"

type OrderSummaryProps = {
  order: HttpTypes.StoreOrder
  /** 會員頁用：小標題跟同一頁其他段落一樣大 */
  compact?: boolean
  /**
   * 要顯示的總計；沒給就用 order.total。
   * 會員頁傳訂單狀態裡的金額：付款取消時 Medusa 的 order.total 會變 0，總計會變成空白。
   */
  total?: number | null
}

const OrderSummary = ({ order, compact, total }: OrderSummaryProps) => {
  const getAmount = (amount?: number | null) => {
    if (!amount) {
      return
    }

    return convertToLocale({
      amount,
      currency_code: order.currency_code,
    })
  }

  return (
    <div>
      {compact ? (
        <SectionHeading>訂單摘要</SectionHeading>
      ) : (
        <h2 className="text-base-semi text-ink">訂單摘要</h2>
      )}
      <div className="text-small-regular text-ui-fg-base my-2">
        <div className="flex items-center justify-between text-base-regular text-ui-fg-base mb-2">
          <span>小計</span>
          <span>{getAmount(order.subtotal)}</span>
        </div>
        <div className="flex flex-col gap-y-1">
          {order.discount_total > 0 && (
            <div className="flex items-center justify-between">
              <span>折扣</span>
              <span>- {getAmount(order.discount_total)}</span>
            </div>
          )}
          {order.gift_card_total > 0 && (
            <div className="flex items-center justify-between">
              <span>折扣</span>
              <span>- {getAmount(order.gift_card_total)}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span>運費</span>
            <span>{getAmount(order.shipping_total)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>稅金</span>
            <span>{getAmount(order.tax_total)}</span>
          </div>
        </div>
        <div className="h-px w-full border-b border-gray-200 border-dashed my-4" />
        <div className="flex items-center justify-between text-base-regular text-ink mb-2">
          <span>總計</span>
          <span>{getAmount(total ?? order.total)}</span>
        </div>
      </div>
    </div>
  )
}

export default OrderSummary
