/**
 * 規格開了「沒庫存也能下單」（allow_backorder）就是預購，客人下單後店家才叫貨。
 * 預購品項不送 ERP，含預購的訂單不自動建物流單。
 * 規則見 docs/preorder.md。
 */

import type { MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

// storefront 有相同文案（apps/storefront/src/lib/util/preorder.ts），兩處必須一起改
export const PREORDER_SHIP_TEXT = "下單後約 2–3 週出貨"

/** 查出預購規格的 variant id，空清單不查詢。 */
export async function loadPreorderVariantIds(
  query: RemoteQueryFunction,
  variantIds: Array<string | null | undefined>
): Promise<Set<string>> {
  const ids = Array.from(
    new Set(
      variantIds.filter((id): id is string => id != null && id !== "")
    )
  )
  if (ids.length === 0) return new Set<string>()

  const { data } = await query.graph({
    entity: "variant",
    fields: ["id", "allow_backorder"],
    filters: { id: ids },
  })
  const variants = data as Array<{
    id: string
    allow_backorder?: boolean | null
  }>

  return new Set(
    variants
      .filter((variant) => variant.allow_backorder === true)
      .map((variant) => variant.id)
  )
}

/** 判斷訂單品項是否為預購。 */
export function isPreorderLine(
  line: { variant_id?: string | null },
  preorderVariantIds: Set<string>
): boolean {
  const variantId = line.variant_id
  return variantId != null && preorderVariantIds.has(variantId)
}

/** 查出指定訂單中所有預購品項的 id。 */
export async function loadPreorderLineItemIds(
  container: MedusaContainer,
  orderId: string
): Promise<string[]> {
  const query = container.resolve<RemoteQueryFunction>(
    ContainerRegistrationKeys.QUERY
  )
  const { data } = await query.graph({
    entity: "order",
    // items 要用 items.* 整包取，見 workflows/send-order-confirmation.ts 開頭說明
    fields: ["id", "items.*"],
    filters: { id: orderId },
  })
  const items =
    (
      data[0] as
        | { items?: Array<{ id: string; variant_id?: string | null }> }
        | undefined
    )?.items ?? []
  const preorderVariantIds = await loadPreorderVariantIds(
    query,
    items.map((item) => item.variant_id)
  )

  return items
    .filter((item) => isPreorderLine(item, preorderVariantIds))
    .map((item) => item.id)
}
