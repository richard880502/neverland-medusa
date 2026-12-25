/**
 * 「未結帳購物車」的統計規則（docs/abandoned-carts.md）：哪些購物車算放著沒結帳、
 * 走到結帳的哪一步、哪些商品最常被放進去卻沒買。
 *
 * 只做計算，不碰資料庫；資料由 api/admin/abandoned-carts/route.ts 讀出來再交給這裡。
 */

/** 多久沒動才算「放著沒結帳」。還在逛、正在結帳的不算。 */
export const ABANDONED_CART_IDLE_MINUTES = 60

/** 後台可以選的統計期間（天） */
export const ABANDONED_CART_PERIODS = [7, 30, 90] as const

export const ABANDONED_CART_DEFAULT_PERIOD = 30

/**
 * 前台購物車 cookie 的有效天數（apps/storefront/src/lib/data/cookies.ts 的
 * setCartId）。購物車建立超過這個天數，客人的瀏覽器就不會再帶它回來，所以
 * 讀資料時只要往前多抓這幾天建立的購物車，就不會漏掉期間內還有動作的。
 * 例外：從付款頁回來時 cookie 會重新起算，這種購物車可能活得更久；很少見，
 * 漏掉也只是少算一台，所以不另外處理。
 */
export const CART_COOKIE_DAYS = 7

/** 一次最多讀幾台購物車，超過就在頁面上提醒結果可能不完整 */
export const ABANDONED_CART_SCAN_LIMIT = 2000

/** 明細最多列幾台（最新的在前） */
export const ABANDONED_CART_LIST_LIMIT = 100

/** 走到結帳的哪一步，順序由淺到深 */
export const ABANDONED_CART_STAGES = [
  "cart",
  "address",
  "shipping",
  "payment",
] as const

export type AbandonedCartStage = (typeof ABANDONED_CART_STAGES)[number]

type DateLike = string | Date | null | undefined

export type CartLineInput = {
  id: string
  title?: string | null
  product_id?: string | null
  product_title?: string | null
  variant_id?: string | null
  variant_title?: string | null
  thumbnail?: string | null
  quantity?: unknown
  unit_price?: unknown
  created_at?: DateLike
  updated_at?: DateLike
}

export type CartInput = {
  id: string
  email?: string | null
  customer_id?: string | null
  /** 這位顧客有沒有註冊帳號（訪客結帳也會有 customer_id，所以不能只看它） */
  customer?: { has_account?: boolean | null } | null
  currency_code?: string | null
  created_at?: DateLike
  updated_at?: DateLike
  completed_at?: DateLike
  shipping_address?: {
    first_name?: string | null
    phone?: string | null
    address_1?: string | null
  } | null
  shipping_methods?: { id: string }[] | null
  payment_collection?: { payment_sessions?: { id: string }[] | null } | null
  items?: CartLineInput[] | null
}

export type AbandonedCartProduct = {
  product_id: string
  title: string
  thumbnail: string | null
  /** 有幾台購物車放了這件商品 */
  carts: number
  quantity: number
  amount: number
  variants: { variant_id: string; title: string; quantity: number }[]
}

export type AbandonedCartRow = {
  id: string
  last_activity_at: string
  is_member: boolean
  email: string | null
  stage: AbandonedCartStage
  quantity: number
  amount: number
  lines: { title: string; variant_title: string | null; quantity: number }[]
}

export type AbandonedCartsReport = {
  period_days: number
  idle_minutes: number
  currency_code: string
  summary: {
    carts: number
    quantity: number
    amount: number
    member_carts: number
    guest_carts: number
    by_stage: Record<AbandonedCartStage, number>
  }
  /** 件數多的在前 */
  products: AbandonedCartProduct[]
  /** 最近有動作的在前，最多 ABANDONED_CART_LIST_LIMIT 台 */
  carts: AbandonedCartRow[]
}

/** 網址上的 days 不是可選的期間時，用預設期間 */
export function resolvePeriodDays(raw: unknown): number {
  const days = Number(Array.isArray(raw) ? raw[0] : raw)
  return (ABANDONED_CART_PERIODS as readonly number[]).includes(days)
    ? days
    : ABANDONED_CART_DEFAULT_PERIOD
}

/** 讀資料時要往前抓到哪一天建立的購物車（理由見 CART_COOKIE_DAYS） */
export function scanSince(now: Date, periodDays: number): Date {
  return new Date(
    now.getTime() - (periodDays + CART_COOKIE_DAYS) * 24 * 60 * 60 * 1000
  )
}

/** Medusa 的金額可能是數字、字串或 BigNumber 物件 */
function toNumber(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0
  }
  if (typeof value === "string") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  if (value && typeof value === "object") {
    const big = value as { numeric?: unknown; value?: unknown }
    return toNumber(big.numeric ?? big.value)
  }
  return 0
}

function toTime(value: DateLike): number {
  if (!value) {
    return 0
  }
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : 0
}

/**
 * 最後一次有動作的時間。加商品、改數量只會更新品項，不一定會更新購物車本身，
 * 所以兩邊都要看。
 */
function lastActivity(cart: CartInput): number {
  return Math.max(
    toTime(cart.updated_at),
    toTime(cart.created_at),
    ...(cart.items ?? []).flatMap((item) => [
      toTime(item.updated_at),
      toTime(item.created_at),
    ])
  )
}

function stageOf(cart: CartInput): AbandonedCartStage {
  if ((cart.payment_collection?.payment_sessions ?? []).length > 0) {
    return "payment"
  }
  if ((cart.shipping_methods ?? []).length > 0) {
    return "shipping"
  }
  // 會員的購物車一開始就有只填國家的空地址，有姓名和電話才算真的填過收件資料
  if (cart.shipping_address?.first_name && cart.shipping_address?.phone) {
    return "address"
  }
  return "cart"
}

export function buildAbandonedCartsReport(
  carts: CartInput[],
  options: { now: Date; periodDays: number }
): AbandonedCartsReport {
  const nowTime = options.now.getTime()
  const periodStart = nowTime - options.periodDays * 24 * 60 * 60 * 1000
  const idleBefore = nowTime - ABANDONED_CART_IDLE_MINUTES * 60 * 1000

  const byStage = Object.fromEntries(
    ABANDONED_CART_STAGES.map((stage) => [stage, 0])
  ) as Record<AbandonedCartStage, number>
  const products = new Map<string, AbandonedCartProduct>()
  const rows: AbandonedCartRow[] = []
  let currencyCode = ""

  for (const cart of carts) {
    if (cart.completed_at) {
      continue
    }

    const lines = (cart.items ?? [])
      .map((item) => ({ item, quantity: toNumber(item.quantity) }))
      .filter(({ quantity }) => quantity > 0)
    if (lines.length === 0) {
      continue
    }

    const activity = lastActivity(cart)
    if (activity < periodStart || activity > idleBefore) {
      continue
    }

    currencyCode ||= cart.currency_code ?? ""
    const stage = stageOf(cart)
    byStage[stage] += 1

    let quantity = 0
    let amount = 0
    const seenProducts = new Set<string>()

    for (const { item, quantity: lineQuantity } of lines) {
      const lineAmount = toNumber(item.unit_price) * lineQuantity
      quantity += lineQuantity
      amount += lineAmount

      // 商品被刪掉的舊品項沒有 product_id，用品項名稱歸在一起
      const productId =
        item.product_id ?? `deleted:${item.product_title ?? item.title ?? ""}`
      const product = products.get(productId) ?? {
        product_id: productId,
        title: item.product_title ?? item.title ?? "（已刪除的商品）",
        thumbnail: item.thumbnail ?? null,
        carts: 0,
        quantity: 0,
        amount: 0,
        variants: [],
      }
      products.set(productId, product)

      if (!seenProducts.has(productId)) {
        seenProducts.add(productId)
        product.carts += 1
      }
      product.quantity += lineQuantity
      product.amount += lineAmount

      const variantId = item.variant_id ?? ""
      const variant = product.variants.find((v) => v.variant_id === variantId)
      if (variant) {
        variant.quantity += lineQuantity
      } else {
        product.variants.push({
          variant_id: variantId,
          title: item.variant_title ?? "",
          quantity: lineQuantity,
        })
      }
    }

    rows.push({
      id: cart.id,
      last_activity_at: new Date(activity).toISOString(),
      is_member: Boolean(cart.customer?.has_account),
      email: cart.email ?? null,
      stage,
      quantity,
      amount,
      lines: lines.map(({ item, quantity: lineQuantity }) => ({
        title: item.product_title ?? item.title ?? "",
        variant_title: item.variant_title ?? null,
        quantity: lineQuantity,
      })),
    })
  }

  rows.sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at))

  const productList = [...products.values()]
    .map((product) => ({
      ...product,
      variants: [...product.variants].sort((a, b) => b.quantity - a.quantity),
    }))
    .sort(
      (a, b) =>
        b.quantity - a.quantity ||
        b.carts - a.carts ||
        a.title.localeCompare(b.title)
    )

  const memberCarts = rows.filter((row) => row.is_member).length

  return {
    period_days: options.periodDays,
    idle_minutes: ABANDONED_CART_IDLE_MINUTES,
    currency_code: currencyCode,
    summary: {
      carts: rows.length,
      quantity: rows.reduce((sum, row) => sum + row.quantity, 0),
      amount: rows.reduce((sum, row) => sum + row.amount, 0),
      member_carts: memberCarts,
      guest_carts: rows.length - memberCarts,
      by_stage: byStage,
    },
    products: productList,
    carts: rows.slice(0, ABANDONED_CART_LIST_LIMIT),
  }
}
