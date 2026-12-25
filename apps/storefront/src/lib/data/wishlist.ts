"use server"

import { sdk } from "@lib/config"

import { getAuthHeaders } from "./cookies"

/*
 * 我的最愛（docs/wishlist.md）。頁面是靜態產生的，讀不到登入 cookie，
 * 所以收藏狀態由瀏覽器呼叫這些函式另外讀（lib/hooks/use-wishlist.ts）。
 *
 * 新增／移除一律用回傳值表示結果，不丟錯誤：
 * 正式版會把 Server Action 丟出的錯誤訊息遮掉。
 */

export type WishlistAddResult = "added" | "exists" | "limit_reached"

export type WishlistMutationResult =
  | { ok: true; productIds: string[]; result?: WishlistAddResult }
  | { ok: false; reason: "login_required" | "failed" }

const isUnauthorized = (error: unknown) =>
  (error as { status?: number } | null)?.status === 401

export async function getWishlistProductIds(): Promise<string[] | null> {
  const headers = { ...(await getAuthHeaders()) }

  if (!headers.authorization) {
    return null
  }

  try {
    const { product_ids } = await sdk.client.fetch<{
      product_ids: string[]
      limit: number
    }>("/store/customers/me/wishlist", {
      method: "GET",
      headers,
      cache: "no-store",
    })

    return product_ids ?? []
  } catch (error) {
    if (isUnauthorized(error)) {
      return null
    }

    // 後端暫時出錯時當成還沒收藏，頁面照常顯示
    return []
  }
}

export async function addWishlistProduct(
  productId: string
): Promise<WishlistMutationResult> {
  const headers = { ...(await getAuthHeaders()) }

  if (!headers.authorization) {
    return { ok: false, reason: "login_required" }
  }

  try {
    const { product_ids, result } = await sdk.client.fetch<{
      result: WishlistAddResult
      product_ids: string[]
      limit: number
    }>("/store/customers/me/wishlist", {
      method: "POST",
      body: { product_id: productId },
      headers,
      cache: "no-store",
    })

    return { ok: true, productIds: product_ids ?? [], result }
  } catch (error) {
    if (isUnauthorized(error)) {
      return { ok: false, reason: "login_required" }
    }

    return { ok: false, reason: "failed" }
  }
}

export async function removeWishlistProduct(
  productId: string
): Promise<WishlistMutationResult> {
  const headers = { ...(await getAuthHeaders()) }

  if (!headers.authorization) {
    return { ok: false, reason: "login_required" }
  }

  try {
    const { product_ids } = await sdk.client.fetch<{
      product_ids: string[]
      limit: number
    }>(`/store/customers/me/wishlist/${encodeURIComponent(productId)}`, {
      method: "DELETE",
      headers,
      cache: "no-store",
    })

    return { ok: true, productIds: product_ids ?? [] }
  } catch (error) {
    if (isUnauthorized(error)) {
      return { ok: false, reason: "login_required" }
    }

    return { ok: false, reason: "failed" }
  }
}
