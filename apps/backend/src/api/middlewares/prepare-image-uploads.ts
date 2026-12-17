import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import { describeError } from "../../lib/describe-error"
import { prepareImage } from "../../lib/prepare-image"

// MedusaRequest 型別裡沒有 files（multer 的型別沒接上來），
// 這裡用窄化的本地型別取用，不使用 any。
interface UploadFile {
  originalname: string
  mimetype: string
  buffer: Buffer
  size: number
}

/**
 * 掛在 /admin/uploads 上：Medusa 內建的 multer 已經把檔案放進記憶體，
 * 這裡就地換成處理過的圖片，後面的存檔流程完全不用改。
 */
export const prepareImageUploads = async (
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> => {
  const files =
    (req as unknown as { files?: UploadFile[] }).files ?? []
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  for (const file of files) {
    try {
      const prepared = await prepareImage(
        {
          filename: file.originalname,
          mimeType: file.mimetype,
          buffer: file.buffer,
        },
        logger
      )
      file.originalname = prepared.filename
      file.mimetype = prepared.mimeType
      file.buffer = prepared.buffer
      file.size = prepared.buffer.length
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
  }

  next()
}
