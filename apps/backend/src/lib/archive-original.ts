 // 上傳時把相機原檔另外存一份到不公開的儲存桶，之後要重做更大或更清楚的版本時用；
 // 檔名是「處理後檔案」的 SHA-256，拿任何一張公開的商品圖算雜湊就找得到原檔；
 // 存失敗不影響上傳。規則見 docs/product-images.md。
import { createHash } from "node:crypto"
import { extname } from "node:path"
import type { Logger } from "@medusajs/framework/types"
import { describeError } from "./describe-error"
import { createOriginalsArchive, type OriginalsArchive } from "./media-bucket"

type UploadedFile = { filename: string; mimeType: string; buffer: Buffer }

/** 原檔的存放路徑：處理後檔案的 SHA-256，前兩碼當資料夾，副檔名沿用原檔 */
export function originalKey(processed: Buffer, originalFilename: string): string {
  const hash = createHash("sha256").update(processed).digest("hex")
  const ext = extname(originalFilename).toLowerCase()
  // 檔名是使用者給的，只留安全的副檔名
  const safeExt = /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : ""
  return `${hash.slice(0, 2)}/${hash}${safeExt}`
}

// undefined 代表還沒建立；null 代表沒設定儲存空間
let archive: OriginalsArchive | null | undefined

/** 處理過的圖片才另存原檔；沒有處理（原檔就是公開的那張）不用存 */
export async function archiveOriginal(
  original: UploadedFile,
  processed: UploadedFile,
  logger: Logger
): Promise<void> {
  if (processed.buffer === original.buffer) return

  if (archive === undefined) archive = createOriginalsArchive()
  if (archive === null) return

  try {
    await archive.put(
      originalKey(processed.buffer, original.filename),
      original.buffer,
      original.mimeType
    )
  } catch (error) {
    logger.warn(`[image] 原檔備份失敗，不影響上傳：${describeError(error)}`)
  }
}
