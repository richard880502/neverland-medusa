/**
 * 外島宅配運費：把「收件地址是否為外島」放進運送選項 context。
 *
 * 運送選項規則（is_outlying_island）靠這個欄位決定哪個郵局宅配選項可用，
 * 見 lib/outlying-island.ts。兩個 workflow 都要掛，結帳頁列選項
 * （listShippingOptionsForCart）與加入運送方式／地址變更後重新計價
 * （listShippingOptionsForCartWithPricing）才會一致。
 *
 * 超商取貨選項沒有這條規則，不受影響。
 */

import {
  listShippingOptionsForCartWithPricingWorkflow,
  listShippingOptionsForCartWorkflow,
} from "@medusajs/medusa/core-flows"
import { StepResponse } from "@medusajs/framework/workflows-sdk"

import {
  isOutlyingIslandPostalCode,
  OUTLYING_ISLAND_CONTEXT_KEY,
} from "../../lib/outlying-island"

type CartWithAddress = {
  shipping_address?: { postal_code?: string | null } | null
}

const buildContext = ({ cart }: { cart: unknown }) =>
  new StepResponse({
    [OUTLYING_ISLAND_CONTEXT_KEY]: `${isOutlyingIslandPostalCode(
      (cart as CartWithAddress | null)?.shipping_address?.postal_code
    )}`,
  })

listShippingOptionsForCartWorkflow.hooks.setShippingOptionsContext(buildContext)
listShippingOptionsForCartWithPricingWorkflow.hooks.setShippingOptionsContext(
  buildContext
)
