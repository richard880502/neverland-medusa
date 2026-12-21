// 每 5 分鐘替還沒有縮圖的商品圖補做 600／1200／1600 寬的 WebP
// 商品主圖（thumbnail）和所有商品圖片都算，草稿商品也算（上架前就先做好）

import type { Logger, MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ensureImageVariants } from "../lib/ensure-image-variants"
import { createMediaBucket } from "../lib/media-bucket"

// 壞掉、轉不出縮圖的圖記在這裡，同一次啟動期間不再重試
const failedKeys = new Set<string>()

export default async function ensureImageVariantsJob(container: MedusaContainer): Promise<void> {
  const bucket = createMediaBucket()
  // 本機沒有設定儲存桶，直接跳過
  if (!bucket) return

  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product", fields: ["thumbnail", "images.url"] })
  const products = data as Array<{ thumbnail?: string | null; images?: Array<{ url?: string | null }> | null }>
  const urls = products.flatMap((product) => [product.thumbnail, ...(product.images ?? []).map((image) => image.url)])
  const result = await ensureImageVariants({ urls, bucket, logger, failedKeys })

  // 原圖缺失不記 log，避免每 5 分鐘重複刷屏
  if (result.created > 0 || result.failed > 0) {
    logger.info(`[image-variants] 補好 ${result.created} 張、失敗 ${result.failed} 張、還有 ${result.pending} 張下一輪處理`)
  }
}

export const config = { name: "ensure-image-variants", schedule: "*/5 * * * *" }
