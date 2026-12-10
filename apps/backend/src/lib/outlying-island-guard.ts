/**
 * 結帳最後一道檢查：購物車上的運送方式必須符合收件地址。
 *
 * 平常運送方式在「加入運送方式」與「地址變更」時就已經依規則檢查／重新
 * 計價（見 workflows/hooks/shipping-options-context.ts）。這裡在建立訂單前
 * 再驗一次，避免任何旁路（舊購物車、直接打 Store API）讓外島地址拿到
 * 本島運費，或本島地址選到外島運費。
 */

import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"

import {
  isOptionAllowedForAddress,
  isOutlyingIslandPostalCode,
} from "./outlying-island"

type RuleRow = {
  attribute?: string | null
  operator?: string | null
  value?: string | string[] | null
}

export async function assertShippingMatchesAddress(
  query: RemoteQueryFunction,
  cartId: string
): Promise<void> {
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "shipping_address.postal_code",
      "shipping_methods.shipping_option_id",
    ],
    filters: { id: cartId },
  })

  const cart = carts[0] as
    | {
        shipping_address?: { postal_code?: string | null } | null
        shipping_methods?: Array<{ shipping_option_id?: string | null }>
      }
    | undefined

  const optionIds = (cart?.shipping_methods ?? [])
    .map((method) => method.shipping_option_id)
    .filter((id): id is string => !!id)

  if (!cart || !optionIds.length) {
    return
  }

  const { data: options } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "rules.attribute", "rules.operator", "rules.value"],
    filters: { id: optionIds },
  })

  const isIsland = isOutlyingIslandPostalCode(cart.shipping_address?.postal_code)

  const mismatch = (options as Array<{ id: string; rules?: RuleRow[] | null }>).some(
    (option) => !isOptionAllowedForAddress(option.rules, isIsland)
  )

  if (mismatch) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "運送方式與收件地址不符（外島與本島運費不同），請回到運送步驟重新選擇"
    )
  }
}
