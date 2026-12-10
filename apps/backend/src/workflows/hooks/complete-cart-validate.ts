/**
 * 貨到付款只限綠界 7-11／全家超商取貨。
 *
 * payment provider 看不到購物車（見 modules/cod-payment/lib/cod-rules.ts），
 * 所以改掛在 completeCartWorkflow 的 validate hook：它在授權付款與建立
 * 訂單之前執行，丟錯會中止整個流程。非 COD 的購物車完全不受影響。
 *
 * 同一個 hook 也在正式站擋下「測試付款」pp_system_default（見
 * lib/test-payment.ts）。
 */

import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { CART_METADATA_KEY } from "../../modules/ecpay-logistics/lib/callbacks"
import { COD_PROVIDER_ID } from "../../modules/cod-payment/lib/constants"
import { evaluateCodEligibility } from "../../modules/cod-payment/lib/cod-rules"
import { assertShippingMatchesAddress } from "../../lib/outlying-island-guard"
import {
  isTestPaymentAllowed,
  TEST_PAYMENT_PROVIDER_ID,
} from "../../lib/test-payment"

completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  const query = container.resolve<RemoteQueryFunction>(
    ContainerRegistrationKeys.QUERY
  )

  // 外島／本島宅配運費必須與收件地址相符（見 lib/outlying-island.ts）
  await assertShippingMatchesAddress(
    query,
    (cart as { id: string }).id
  )

  const { data: carts } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "total",
      "metadata",
      "shipping_methods.shipping_option_id",
      "payment_collection.payment_sessions.provider_id",
    ],
    filters: { id: (cart as { id: string }).id },
  })

  const fullCart = carts[0] as
    | {
        total?: number
        metadata?: Record<string, unknown> | null
        shipping_methods?: Array<{ shipping_option_id?: string | null }>
        payment_collection?: {
          payment_sessions?: Array<{ provider_id?: string }>
        } | null
      }
    | undefined

  const sessions = fullCart?.payment_collection?.payment_sessions ?? []

  if (
    sessions.some((session) => session.provider_id === TEST_PAYMENT_PROVIDER_ID) &&
    !isTestPaymentAllowed()
  ) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "此付款方式目前不開放，請改選其他付款方式"
    )
  }

  const usesCod = sessions.some(
    (session) => session.provider_id === COD_PROVIDER_ID
  )

  if (!fullCart || !usesCod) {
    return
  }

  const optionIds = (fullCart.shipping_methods ?? [])
    .map((method) => method.shipping_option_id)
    .filter((id): id is string => !!id)

  const { data: options } = optionIds.length
    ? await query.graph({
        entity: "shipping_option",
        fields: ["id", "metadata"],
        filters: { id: optionIds },
      })
    : { data: [] as Array<{ id: string; metadata?: Record<string, unknown> | null }> }

  const subTypeById = new Map<string, string | undefined>(
    (
      options as Array<{ id: string; metadata?: Record<string, unknown> | null }>
    ).map((option) => [
      option.id,
      option.metadata?.ecpay_logistics_sub_type as string | undefined,
    ])
  )

  const result = evaluateCodEligibility({
    shippingOptionSubTypes: (fullCart.shipping_methods ?? []).map((method) =>
      method.shipping_option_id
        ? subTypeById.get(method.shipping_option_id)
        : undefined
    ),
    storeSelection: fullCart.metadata?.[CART_METADATA_KEY] as
      | { logistics_sub_type?: string; store_id?: string }
      | undefined,
    total: Number(fullCart.total ?? 0),
  })

  if (!result.ok) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, result.reason)
  }
})
