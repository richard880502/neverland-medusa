import type { Logger } from "@medusajs/framework/types"

import { archiveOriginal } from "./archive-original"
import { compressImage } from "./compress-image"
import { describeError } from "./describe-error"
import { heicToJpeg, isHeic, toJpegFilename } from "./heic-to-jpeg"

export type ImageFile = {
  filename: string
  mimeType: string
  buffer: Buffer
}

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".")
  return dot === -1 ? "(無副檔名)" : name.slice(dot)
}

const asJpeg = (file: ImageFile, buffer: Buffer): ImageFile => ({
  filename: toJpegFilename(file.filename),
  mimeType: "image/jpeg",
  buffer,
})

/** 壓縮失敗只是少了最佳化，照片本身還能用，所以保留原檔、不擋存檔。 */
const compress = async (file: ImageFile, logger: Logger): Promise<ImageFile> => {
  try {
    const compressed = await compressImage(file.buffer)
    return compressed ? asJpeg(file, compressed.buffer) : file
  } catch (error) {
    logger.warn(`[image] 壓縮失敗，保留原檔：${describeError(error)}`)
    return file
  }
}

/**
 * 圖片存檔前的共用處理：iPhone 的 HEIC 轉成 JPEG，再縮到適合網頁的大小。
 * 後台上傳和 MCP 都走這裡；不是圖片、或不適合壓縮的檔案原樣傳回。
 *
 * HEIC 轉不出來會往外丟：那張照片在瀏覽器裡也看不了，留著沒有意義。
 * 多張圖片請一張一張處理，同時解碼會把記憶體吃光。
 */
export async function prepareImage(
  file: ImageFile,
  logger: Logger
): Promise<ImageFile> {
  const readable = isHeic(file.buffer)
    ? asJpeg(file, await heicToJpeg(file.buffer))
    : file
  const prepared = await compress(readable, logger)
  // 處理過的照片另存相機原檔（不公開），之後要重做更清楚的版本時用
  await archiveOriginal(file, prepared, logger)

  // 只記副檔名與大小，不記檔名（檔名屬於使用者資料）
  logger.info(
    `[image] ${extensionOf(file.filename)}，${file.buffer.length} → ${prepared.buffer.length} bytes`
  )

  return prepared
}
