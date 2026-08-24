import { createHash } from "node:crypto"

/**
 * 批次商品 draft 的輸入形狀跟純驗證規則。刻意抽成純函式（不碰資料庫），
 * prepare_product_batch／commit_product_batch 兩個工具共用同一套規則，
 * 且方便寫 unit test（照這個專案的慣例，商業邏輯放 workflow，但
 * 「不需要查資料庫就能判斷」的規則抽出來當純函式更好測）。
 */

export const MAX_BATCH_SIZE = 100

export type ProductBatchVariantInput = {
  title: string
  sku: string
  options: Record<string, string>
  prices: Array<{ amount: number; currency_code: string }>
  inventory_quantity?: number
}

export type ProductBatchItemInput = {
  action: "create" | "update"
  id?: string
  handle?: string
  title?: string
  description?: string
  category_ids?: string[]
  collection_id?: string
  sales_channel_ids?: string[]
  metadata?: Record<string, unknown>
  variants?: ProductBatchVariantInput[]
  /** 故意保留這個欄位只是為了偵測、警告並忽略——圖片/媒體屬於 issue 的
   * Phase 3，這裡不處理遠端圖片抓取，避免提前開 SSRF 風險的口子。 */
  images?: unknown
}

export type ProductBatchItemResult = {
  index: number
  action: "CREATE" | "UPDATE" | "SKIP" | "ERROR"
  errors: string[]
  warnings: string[]
}

export type ProductBatchValidationContext = {
  allowedCurrencyCodes: Set<string>
  existingCategoryIds: Set<string>
  existingCollectionIds: Set<string>
  existingSalesChannelIds: Set<string>
  existingProductIds: Set<string>
}

export type ProductBatchValidationResult = {
  create_count: number
  update_count: number
  errors: string[]
  warnings: string[]
  items: ProductBatchItemResult[]
}

function validateVariant(
  variant: ProductBatchVariantInput,
  context: ProductBatchValidationContext,
  errors: string[]
): void {
  if (!variant.sku) {
    errors.push(`variant「${variant.title}」缺少 SKU`)
  }

  if (!variant.prices?.length) {
    errors.push(`variant「${variant.title}」沒有任何價格`)
    return
  }

  for (const price of variant.prices) {
    if (!context.allowedCurrencyCodes.has(price.currency_code)) {
      errors.push(
        `variant「${variant.title}」的幣別「${price.currency_code}」不是這個商店支援的幣別`
      )
    }

    if (!Number.isFinite(price.amount) || price.amount < 0) {
      errors.push(`variant「${variant.title}」的價格金額不合法：${price.amount}`)
    }
  }

  if (
    variant.inventory_quantity !== undefined &&
    (!Number.isFinite(variant.inventory_quantity) ||
      variant.inventory_quantity < 0)
  ) {
    errors.push(`variant「${variant.title}」的庫存數量不合法`)
  }
}

export function validateProductBatch(
  items: ProductBatchItemInput[],
  context: ProductBatchValidationContext
): ProductBatchValidationResult {
  const batchErrors: string[] = []
  const batchWarnings: string[] = []

  if (items.length > MAX_BATCH_SIZE) {
    batchErrors.push(
      `單次最多 ${MAX_BATCH_SIZE} 筆商品，這批有 ${items.length} 筆，請分批送出`
    )
  }

  const seenSkus = new Set<string>()
  const seenHandles = new Set<string>()

  const itemResults: ProductBatchItemResult[] = items.map((item, index) => {
    const errors: string[] = []
    const warnings: string[] = []

    if (item.images !== undefined) {
      warnings.push(
        "images 欄位已被忽略——批次上架的圖片/媒體處理屬於之後的階段，這一輪不支援"
      )
    }

    if (item.action === "create") {
      if (!item.title) {
        errors.push("缺少 title")
      }

      if (!item.handle) {
        errors.push("缺少 handle")
      } else if (seenHandles.has(item.handle)) {
        errors.push(`handle「${item.handle}」在這批裡重複`)
      } else {
        seenHandles.add(item.handle)
      }
    } else {
      if (!item.id) {
        errors.push("update 缺少 id")
      } else if (!context.existingProductIds.has(item.id)) {
        errors.push(`找不到商品 id「${item.id}」`)
      }
    }

    for (const categoryId of item.category_ids ?? []) {
      if (!context.existingCategoryIds.has(categoryId)) {
        errors.push(`找不到分類 id「${categoryId}」`)
      }
    }

    if (
      item.collection_id &&
      !context.existingCollectionIds.has(item.collection_id)
    ) {
      errors.push(`找不到 collection id「${item.collection_id}」`)
    }

    for (const channelId of item.sales_channel_ids ?? []) {
      if (!context.existingSalesChannelIds.has(channelId)) {
        errors.push(`找不到 sales channel id「${channelId}」`)
      }
    }

    const skusInThisItem = new Set<string>()
    for (const variant of item.variants ?? []) {
      validateVariant(variant, context, errors)

      if (variant.sku) {
        if (seenSkus.has(variant.sku) || skusInThisItem.has(variant.sku)) {
          errors.push(`SKU「${variant.sku}」在這批裡重複`)
        }
        skusInThisItem.add(variant.sku)
      }
    }
    skusInThisItem.forEach((sku) => seenSkus.add(sku))

    if (!item.variants?.length) {
      errors.push("商品沒有任何 variant")
    }

    return {
      index,
      action: errors.length
        ? "ERROR"
        : item.action === "create"
          ? "CREATE"
          : "UPDATE",
      errors,
      warnings,
    }
  })

  const createCount = itemResults.filter((r) => r.action === "CREATE").length
  const updateCount = itemResults.filter((r) => r.action === "UPDATE").length

  return {
    create_count: createCount,
    update_count: updateCount,
    errors: batchErrors,
    warnings: batchWarnings,
    items: itemResults,
  }
}

/**
 * 用正規化過的輸入內容算一個穩定的雜湊，當 commit_product_batch 的冪等
 * 比對依據——同一個 batch_id 帶不同內容重送時要能被偵測出來，不是只看
 * batch_id 本身。
 */
export function hashProductBatchInput(items: ProductBatchItemInput[]): string {
  return createHash("sha256").update(JSON.stringify(items)).digest("hex")
}

export type PublishPriceCheckInput = {
  title: string
  prices: Array<{ amount: number; currency_code: string }>
}

/**
 * `publish_products` 要用的檢查：每個 variant 至少要有一個「幣別在商店
 * 支援清單內、金額合法」的價格才能發布。跟 validateVariant() 檢查
 * 「批次新增/更新時每一筆價格都要合法」是不同的寬鬆度（那個要求全部
 * 都合法，這裡只要求至少一個合法），刻意分開成獨立函式，不要改動既有
 * validateVariant() 的行為/訊息（那邊已經有測試覆蓋）。
 */
export function hasAtLeastOneAllowedPrice(
  variant: PublishPriceCheckInput,
  allowedCurrencyCodes: Set<string>
): boolean {
  return variant.prices.some(
    (price) =>
      allowedCurrencyCodes.has(price.currency_code) &&
      Number.isFinite(price.amount) &&
      price.amount >= 0
  )
}
