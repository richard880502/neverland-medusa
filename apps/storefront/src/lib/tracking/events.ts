import {
  GA4_MEASUREMENT_ID,
  GA4_SEND_TO,
  GOOGLE_ADS_PURCHASE_SEND_TO,
  TRACKING_CURRENCY,
} from "./config"

// 追蹤事件（只在瀏覽器執行）。所有函式都吞掉例外：廣告攔截器擋掉追蹤碼時，
// 不能影響加入購物車或結帳。

type GtagArgs = unknown[]

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[] | unknown[]
    gtag?: (...args: GtagArgs) => void
    fbq?: (...args: GtagArgs) => void
  }
}

export type TrackItem = {
  /** 商品編號（merchantItemId / merchantGroupId） */
  id: string
  name: string
  /** 單價（TWD，元） */
  price: number
  quantity: number
  variant?: string | null
  category?: string | null
}

const safe = (fn: () => void) => {
  try {
    if (typeof window !== "undefined") fn()
  } catch {
    // 追蹤失敗一律安靜
  }
}

const toGaItem = (item: TrackItem) => ({
  item_id: item.id,
  item_name: item.name,
  price: item.price,
  quantity: item.quantity,
  ...(item.variant ? { item_variant: item.variant } : {}),
  ...(item.category ? { item_category: item.category } : {}),
})

const pushEcommerce = (
  event: string,
  ecommerce: Record<string, unknown> & { value: number },
  analyticsValue = ecommerce.value
) => {
  const layer = (window.dataLayer ??= [])
  // GA4 建議：先清掉前一次的 ecommerce 物件，避免資料殘留
  layer.push({ ecommerce: null })
  layer.push({ event, ecommerce })
  // 電商事件直接送到新舊兩個 GA4 串流。
  window.gtag?.("event", event, {
    ...ecommerce,
    value: analyticsValue,
    send_to: GA4_SEND_TO,
  })
}

const fb = (
  type: "track" | "trackCustom",
  name: string,
  params?: Record<string, unknown>,
  options?: { eventID: string }
) => {
  if (!window.fbq) return
  if (options) window.fbq(type, name, params ?? {}, options)
  else if (params) window.fbq(type, name, params)
  else window.fbq(type, name)
}

const fbContents = (items: TrackItem[]) =>
  items.map((item) => ({
    id: item.id,
    quantity: item.quantity,
    item_price: item.price,
  }))

/** 單頁換頁（第一次載入由載入程式自己送，不在這裡重複送） */
export const trackPageView = () =>
  safe(() => {
    // 舊 GA4 由 GTM 接 dataLayer；新 GA4 的串流關了「依瀏覽器記錄自動計算換頁」，由這裡送。
    ;(window.dataLayer ??= []).push({
      event: "page_view",
      page_location: window.location.href,
      page_path: window.location.pathname,
      page_title: document.title,
    })
    window.gtag?.("event", "page_view", {
      page_location: window.location.href,
      page_title: document.title,
      send_to: GA4_MEASUREMENT_ID,
    })
    fb("track", "PageView")
  })

/** 站內搜尋：浮動搜尋視窗每個關鍵字送一次 */
export const trackSearch = (term: string) =>
  safe(() => {
    ;(window.dataLayer ??= []).push({ event: "search", search_term: term })
    window.gtag?.("event", "search", {
      search_term: term,
      send_to: GA4_SEND_TO,
    })
    fb("track", "Search", { search_string: term })
  })

export const trackViewItem = (item: TrackItem) =>
  safe(() => {
    const value = item.price * item.quantity
    pushEcommerce("view_item", {
      currency: TRACKING_CURRENCY,
      value,
      items: [toGaItem(item)],
    })
    fb("track", "ViewContent", {
      content_type: "product",
      content_ids: [item.id],
      content_name: item.name,
      value,
      currency: TRACKING_CURRENCY,
    })
  })

export const trackAddToCart = (item: TrackItem) =>
  safe(() => {
    const value = item.price * item.quantity
    pushEcommerce("add_to_cart", {
      currency: TRACKING_CURRENCY,
      value,
      items: [toGaItem(item)],
    })
    fb("track", "AddToCart", {
      content_type: "product",
      content_ids: [item.id],
      content_name: item.name,
      contents: fbContents([item]),
      value,
      currency: TRACKING_CURRENCY,
    })
  })

/** 加入我的最愛（GA4 建議事件 add_to_wishlist、Meta AddToWishlist） */
export const trackAddToWishlist = (item: TrackItem) =>
  safe(() => {
    const value = item.price * item.quantity
    pushEcommerce("add_to_wishlist", {
      currency: TRACKING_CURRENCY,
      value,
      items: [toGaItem(item)],
    })
    fb("track", "AddToWishlist", {
      content_type: "product",
      content_ids: [item.id],
      content_name: item.name,
      value,
      currency: TRACKING_CURRENCY,
    })
  })

export const trackBeginCheckout = (
  items: TrackItem[],
  value: number,
  analyticsValue: number
) =>
  safe(() => {
    pushEcommerce(
      "begin_checkout",
      {
        currency: TRACKING_CURRENCY,
        value,
        items: items.map(toGaItem),
      },
      analyticsValue
    )
    fb("track", "InitiateCheckout", {
      content_type: "product",
      content_ids: items.map((i) => i.id),
      contents: fbContents(items),
      num_items: items.reduce((n, i) => n + i.quantity, 0),
      value,
      currency: TRACKING_CURRENCY,
    })
  })

export type PurchaseData = {
  /** 內部編號，只用來記住這張訂單送過了 */
  orderId: string
  /** 送給各平台的交易編號（NL 開頭的訂單編號） */
  transactionId: string
  /** 訂單總額（含運費） */
  value: number
  /** GA4 商品金額，扣除折扣，排除運費與稅。 */
  analyticsValue: number
  shipping: number
  tax?: number
  items: TrackItem[]
}

/** 每張訂單只送一次（以 localStorage 記錄訂單編號） */
export const trackPurchase = (data: PurchaseData) =>
  safe(() => {
    const key = `nl_purchase_tracked:${data.orderId}`
    try {
      if (window.localStorage.getItem(key)) return
      window.localStorage.setItem(key, String(Date.now()))
    } catch {
      // localStorage 不能用（隱私模式）：寧可偶爾重送，也不要漏送
    }

    pushEcommerce(
      "purchase",
      {
        transaction_id: data.transactionId,
        value: data.value,
        currency: TRACKING_CURRENCY,
        shipping: data.shipping,
        ...(data.tax != null ? { tax: data.tax } : {}),
        items: data.items.map(toGaItem),
      },
      data.analyticsValue
    )

    window.gtag?.("event", "conversion", {
      send_to: GOOGLE_ADS_PURCHASE_SEND_TO,
      value: data.value,
      currency: TRACKING_CURRENCY,
      transaction_id: data.transactionId,
    })

    fb(
      "track",
      "Purchase",
      {
        content_type: "product",
        content_ids: data.items.map((i) => i.id),
        contents: fbContents(data.items),
        num_items: data.items.reduce((n, i) => n + i.quantity, 0),
        value: data.value,
        currency: TRACKING_CURRENCY,
      },
      { eventID: data.transactionId }
    )
  })
