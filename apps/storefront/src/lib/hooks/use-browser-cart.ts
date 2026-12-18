"use client"

import { retrieveCart } from "@lib/data/cart"
import { CART_UPDATED_EVENT } from "@lib/util/cart-events"
import { HttpTypes } from "@medusajs/types"
import { useEffect, useState } from "react"

/** 購物車裡的商品總件數（同一商品買兩件算 2）。 */
export const countCartItems = (cart?: HttpTypes.StoreCart | null) =>
  cart?.items?.reduce((acc, item) => acc + item.quantity, 0) || 0

// 頁首購物車和浮動按鈕同時要購物車時，只向伺服器拿一次。
let inflight: Promise<HttpTypes.StoreCart | null> | null = null
const loadCartOnce = () => {
  if (!inflight) {
    inflight = retrieveCart().finally(() => {
      inflight = null
    })
  }
  return inflight
}

/**
 * 在瀏覽器讀購物車。靜態產生的頁面讀不到購物車 cookie，所以改在瀏覽器讀，
 * 加入／刪除商品後（CART_UPDATED_EVENT）會自動重讀。
 * `loaded` 在第一次讀到結果後變成 true。
 */
export function useBrowserCart(enabled = true) {
  const [cart, setCart] = useState<HttpTypes.StoreCart | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!enabled) {
      return
    }
    const load = () =>
      loadCartOnce()
        .then((next) => {
          setCart(next)
          setLoaded(true)
        })
        .catch(() => {})

    load()
    window.addEventListener(CART_UPDATED_EVENT, load)
    return () => window.removeEventListener(CART_UPDATED_EVENT, load)
  }, [enabled])

  return { cart, loaded }
}
