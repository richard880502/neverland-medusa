// 找出還沒有縮圖的商品圖並補做；新上傳的圖幾分鐘內會補好，舊圖分幾輪補完
// 縮圖還沒好之前前台會自動改用原圖，所以慢一點沒關係
// 規則見 docs/product-images.md

import type { Logger } from "@medusajs/framework/types"
import { describeError } from "./describe-error"
import { IMAGE_VARIANT_WIDTHS, isVariantKey, keyFromUrl, makeImageVariants, variantKey } from "./image-variants"
import type { MediaBucket } from "./media-bucket"

// 每輪最多處理幾張，避免排程吃滿主機 CPU
export const MAX_IMAGES_PER_RUN = 30

/**
 * created 這輪補好的張數、failed 這輪失敗的張數、
 * pending 還沒處理的張數（下一輪再做）、
 * missingSource 網址指向我們的儲存桶但原圖不在桶裡的張數。
 */
export type EnsureImageVariantsResult = {
  created: number
  failed: number
  pending: number
  missingSource: number
}

export async function ensureImageVariants({
  urls,
  bucket,
  logger,
  limit = MAX_IMAGES_PER_RUN,
  failedKeys,
}: {
  urls: Array<string | null | undefined>
  bucket: MediaBucket
  logger: Logger
  limit?: number
  /** 已經失敗過的圖：不再每輪重試、也不佔名額（服務重新啟動後會再試一次）；失敗的會加進來 */
  failedKeys?: Set<string>
}): Promise<EnsureImageVariantsResult> {
  const keys: Array<string> = []
  const seen = new Set<string>()

  for (const url of urls) {
    if (typeof url !== "string" || url === "") continue

    const key = keyFromUrl(url, bucket.fileUrl)
    if (
      key === null ||
      isVariantKey(key) ||
      variantKey(key, IMAGE_VARIANT_WIDTHS[0]) === null ||
      seen.has(key)
    ) {
      continue
    }

    seen.add(key)
    keys.push(key)
  }

  const existing = await bucket.listKeys()
  const missingSource = keys.filter((key) => !existing.has(key)).length
  const sourceKeys = keys.filter((key) => existing.has(key))
  const missing = sourceKeys.filter((key) =>
    IMAGE_VARIANT_WIDTHS.some(
      (width) => !existing.has(variantKey(key, width) as string)
    )
  )
  const retryable = missing.filter((key) => !failedKeys?.has(key))
  const batch = retryable.slice(0, limit)
  let created = 0
  let failed = 0

  for (const key of batch) {
    try {
      const variants = await makeImageVariants(await bucket.getObject(key))
      for (const variant of variants) {
        await bucket.putObject(
          variantKey(key, variant.width) as string,
          variant.buffer,
          "image/webp"
        )
      }
      created += 1
    } catch (error) {
      failed += 1
      failedKeys?.add(key)
      // 不記檔名，和 prepare-image.ts 一樣
      logger.warn(`[image-variants] 縮圖產生失敗：${describeError(error)}`)
    }
  }

  return { created, failed, pending: retryable.length - batch.length, missingSource }
}
