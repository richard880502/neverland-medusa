"use client"

import { useEffect, useSyncExternalStore } from "react"

import {
  addWishlistProduct,
  getWishlistProductIds,
  removeWishlistProduct,
  type WishlistMutationResult,
} from "@lib/data/wishlist"
import { trackAddToWishlist, type TrackItem } from "@lib/tracking/events"
import {
  ACCOUNT_CHANGED_EVENT,
  requestAccountPopover,
  type AccountChange,
} from "@lib/util/account-events"

// 我的最愛在瀏覽器裡的狀態（docs/wishlist.md）。
//
// 商品頁、商店頁是所有人共用同一份快取，「我有沒有收藏」不能跟著頁面出來，
// 所以由瀏覽器另外讀。一頁可能有幾十顆愛心，全部共用這一份狀態：整頁只向
// 伺服器讀一次，不是每顆愛心各讀一次。

/** loading：還沒讀到；guest：沒登入；ready：已登入，ids 是收藏的商品編號 */
export type WishlistStatus = "loading" | "guest" | "ready"

export type WishlistState = {
  status: WishlistStatus
  ids: ReadonlySet<string>
}

export type WishlistToggleOutcome =
  | "added"
  | "removed"
  | "login_required"
  | "limit_reached"
  | "failed"

/** 沒登入按了愛心，登入後多久內自動補上那一件 */
const PENDING_TTL_MS = 10 * 60 * 1000

const EMPTY: ReadonlySet<string> = new Set()
const LOADING: WishlistState = { status: "loading", ids: EMPTY }
const GUEST: WishlistState = { status: "guest", ids: EMPTY }

let state: WishlistState = LOADING
const listeners = new Set<() => void>()

const setState = (next: WishlistState) => {
  state = next
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// 還在等伺服器回應的新增／移除數量。大於 0 時畫面以使用者剛按的為準，
// 不讓較早送出的回應把它蓋掉；最後一個回應回來才採用伺服器的清單。
let mutations = 0

let inflight: Promise<void> | null = null

const load = (): Promise<void> => {
  if (!inflight) {
    inflight = getWishlistProductIds()
      .then((ids) => {
        if (mutations === 0) {
          setState(
            ids === null ? GUEST : { status: "ready", ids: new Set(ids) }
          )
        }
      })
      // 讀不到（例如斷線）就維持原狀，下次按愛心時會再讀一次
      .catch(() => {})
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

type Pending = { productId: string; trackItem?: TrackItem; at: number }
let pending: Pending | null = null

const askToSignIn = (
  productId: string,
  trackItem?: TrackItem
): WishlistToggleOutcome => {
  pending = { productId, trackItem, at: Date.now() }
  requestAccountPopover()
  return "login_required"
}

const onAccountChanged = (event: Event) => {
  const change = (event as CustomEvent<AccountChange>).detail

  if (change === "signed-out") {
    pending = null
    setState(GUEST)
    return
  }

  void load().then(() => {
    const wanted = pending
    pending = null
    // 剛剛沒登入就按了愛心：登入後幫他補上那一件
    if (
      wanted &&
      Date.now() - wanted.at <= PENDING_TTL_MS &&
      state.status === "ready" &&
      !state.ids.has(wanted.productId)
    ) {
      void toggleWishlist(wanted.productId, wanted.trackItem)
    }
  })
}

let started = false

const start = () => {
  if (started || typeof window === "undefined") {
    return
  }
  started = true
  window.addEventListener(ACCOUNT_CHANGED_EVENT, onAccountChanged)
  void load()
}

/**
 * 收藏或取消收藏一件商品。畫面先變，再等伺服器；失敗就改回來。
 * 沒登入時會請頁首打開會員視窗，並記住這一件，登入後自動補上。
 * `trackItem` 有給的話，真的新增成功時送出 add_to_wishlist 追蹤事件。
 */
export async function toggleWishlist(
  productId: string,
  trackItem?: TrackItem
): Promise<WishlistToggleOutcome> {
  start()

  if (state.status === "loading") {
    await load()
  }
  if (state.status === "loading") {
    return "failed"
  }
  if (state.status === "guest") {
    return askToSignIn(productId, trackItem)
  }

  const wasSaved = state.ids.has(productId)
  const optimistic = new Set(state.ids)
  if (wasSaved) {
    optimistic.delete(productId)
  } else {
    optimistic.add(productId)
  }
  setState({ status: "ready", ids: optimistic })

  mutations += 1
  let result: WishlistMutationResult
  try {
    result = await (wasSaved
      ? removeWishlistProduct(productId)
      : addWishlistProduct(productId))
  } catch {
    result = { ok: false, reason: "failed" }
  } finally {
    mutations -= 1
  }

  if (!result.ok) {
    if (result.reason === "login_required") {
      // 畫面以為已登入，其實登入已過期
      setState(GUEST)
      return askToSignIn(productId, trackItem)
    }
    if (mutations === 0) {
      await load()
    }
    return "failed"
  }

  if (mutations === 0) {
    setState({ status: "ready", ids: new Set(result.productIds) })
  }

  if (wasSaved) {
    return "removed"
  }
  if (result.result === "limit_reached") {
    return "limit_reached"
  }
  if (result.result === "added" && trackItem) {
    trackAddToWishlist(trackItem)
  }
  return "added"
}

const getStatus = () => state.status
const getServerStatus = (): WishlistStatus => "loading"
const getServerSaved = () => false

/** 這件商品有沒有在我的最愛裡。只有這一件的結果改變時才會重畫。 */
export function useIsInWishlist(productId: string): boolean {
  useEffect(start, [])
  return useSyncExternalStore(
    subscribe,
    () => state.ids.has(productId),
    getServerSaved
  )
}

/** 我的最愛目前的讀取狀態 */
export function useWishlistStatus(): WishlistStatus {
  useEffect(start, [])
  return useSyncExternalStore(subscribe, getStatus, getServerStatus)
}
