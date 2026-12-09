"use server"

import { sdk } from "@lib/config"
import { HttpTypes } from "@medusajs/types"
import { getAuthHeaders } from "./cookies"

export type ShippingOptionWithMeta = HttpTypes.StoreCartShippingOption & {
  metadata?: Record<string, unknown> | null
}

/**
 * 列出購物車可用的運送選項，並帶回 metadata（需要靠
 * metadata.ecpay_logistics_sub_type 區分宅配與超商取貨）。
 * 不快取：選項會隨購物車地址／內容變動。
 */
export async function listCartShippingOptionsWithMetadata(
  cartId: string
): Promise<ShippingOptionWithMeta[] | null> {
  const headers = { ...(await getAuthHeaders()) }

  return sdk.client
    .fetch<{ shipping_options: ShippingOptionWithMeta[] }>(
      `/store/shipping-options`,
      {
        method: "GET",
        query: { cart_id: cartId, fields: "+metadata" },
        headers,
        cache: "no-store",
      }
    )
    .then(({ shipping_options }) => shipping_options)
    .catch(() => null)
}
