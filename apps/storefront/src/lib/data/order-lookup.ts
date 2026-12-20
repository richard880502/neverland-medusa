"use server"

import { sdk } from "@lib/config"

export type OrderLookupResult = {
  order_code: string
  created_at?: string
  status: string
  payment_status: string
  currency_code: string
  total: number
  shipping_method: string | null
  pickup_store_name: string | null
  logistics_number: string | null
  items: Array<{
    title: string
    variant_title?: string | null
    quantity: number
    thumbnail?: string | null
  }>
  progress?: {
    is_failed?: boolean
    failed_label?: string | null
    active_index: number
    stage_labels: string[]
    updated_at?: string | null
  } | null
}

// Guest order lookup by order code + checkout email. The backend always
// answers 200 and never distinguishes "wrong code" / "wrong email".
export async function lookupOrderStatus(
  orderCode: string,
  email: string
): Promise<{ order: OrderLookupResult | null; error?: boolean }> {
  try {
    const { order } = await sdk.client.fetch<{
      order: OrderLookupResult | null
    }>("/store/order-status/lookup", {
      method: "POST",
      body: { order_code: orderCode, email },
    })
    return { order: order ?? null }
  } catch {
    return { order: null, error: true }
  }
}
