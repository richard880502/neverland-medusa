import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import type { Logger } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import { compressImage } from "../../lib/compress-image"
import { describeError } from "../../lib/describe-error"
import { heicToJpeg, isHeic, toJpegFilename } from "../../lib/heic-to-jpeg"

// MedusaRequest 型別裡沒有 files（multer 的型別沒接上來），
// 這裡用窄化的本地型別取用，不使用 any。
interface UploadFile {
  originalname: string
  mimetype: string
  buffer: Buffer
  size: number
}

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".")
  return dot === -1 ? "" : name.slice(dot)
}

/**
 * iPhone 的 HEIC 就地換成 JPEG，後面的存檔流程完全不用改。
 * 轉不出來的檔往外丟：那張照片在瀏覽器裡也看不了，留著沒有意義。
 */
const replaceWithJpeg = (file: UploadFile, buffer: Buffer): void => {
  file.buffer = buffer
  file.size = buffer.length
  file.mimetype = "image/jpeg"
  file.originalname = toJpegFilename(file.originalname)
}

const convertHeic = async (file: UploadFile): Promise<void> => {
  if (!isHeic(file.buffer)) return

  replaceWithJpeg(file, await heicToJpeg(file.buffer))
}

/**
 * 依全站上限縮小並統一輸出 JPEG。壓縮失敗只是少了最佳化，
 * 照片本身還是有效的圖片，記一條警告就放過去，不擋整次上傳。
 */
const compress = async (file: UploadFile): Promise<void> => {
  const compressed = await compressImage(file.buffer)
  if (compressed === null) return

  replaceWithJpeg(file, compressed.buffer)
}

/**
 * 掛在 /admin/uploads 上：Medusa 內建的 multer 已經把檔案放進記憶體，
 * 這裡先把 iPhone 的 HEIC 換成 JPG，再依全站上限壓成適合網頁的大小。
 */
export const prepareImageUploads = async (
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> => {
  const files =
    (req as unknown as { files?: UploadFile[] }).files ?? []
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  // 一次處理一個：多張照片同時解碼與壓縮會把記憶體吃光。
  for (const file of files) {
    const extension = extensionOf(file.originalname)
    const before = file.size

    try {
      await convertHeic(file)
    } catch (error) {
      logger.warn(`[image] HEIC 轉檔失敗：${describeError(error)}`)
      next(
        new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "這張 HEIC 照片無法轉成 JPG，請先在手機或電腦轉成 JPG 或 PNG 再上傳。"
        )
      )
      return
    }

    try {
      await compress(file)
    } catch (error) {
      logger.warn(`[image] 壓縮失敗，保留原檔：${describeError(error)}`)
    }

    // 只記副檔名與大小，不記檔名（檔名屬於使用者資料）。
    logger.info(
      `[image] ${extension || "(無副檔名)"}，${before} → ${file.size} bytes`
    )
  }

  next()
}
