import type { IProductModuleService } from "@medusajs/framework/types"
import { createHash } from "node:crypto"

import { updateProductsWorkflow, uploadFilesWorkflow } from "@medusajs/core-flows"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { prepareImage, type ImageFile } from "../../lib/prepare-image"
import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import {
  fromJsonArray,
  toJsonArray,
} from "../../modules/neverland-mcp/lib/json-array"
import { fetchImageSafely } from "../../modules/neverland-mcp/lib/ssrf-safe-fetch"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

const MAX_IMAGES_PER_PRODUCT = 20

export type AttachProductMediaInput = {
  batch_id: string
  connection_id: string
  user_id: string
  product_id: string
  image_urls: string[]
}

export type AttachProductMediaResult = {
  batch_id: string
  status: "completed" | "failed"
  product_id: string
  attached_count: number
  errors: string[]
}

function hashInput(productId: string, imageUrls: string[]): string {
  return createHash("sha256")
    .update(JSON.stringify({ productId, imageUrls }))
    .digest("hex")
}

/**
 * `attach_product_media` 真的把圖片下載下來、驗證格式/大小，再上傳進
 * 商店自己的 MinIO/S3（`uploadFilesWorkflow`，跟 `updateProductsWorkflow`
 * 同一個 `@medusajs/core-flows`，不用另外註冊模組——S3/MinIO provider
 * 已經在 medusa-config.ts 設定好），最後把「自家 MinIO 的網址」（不是
 * 呼叫端給的原始網址）寫進商品的 images 欄位。
 *
 * 這是這個專案第一個會主動 fetch 攻擊者可控網址的地方，SSRF 防護的細節
 * （為什麼不能只信 DNS 查一次、為什麼 URL 裡直接寫 IP 字面值要另外處理、
 * 為什麼不信任 Content-Type header）都在
 * ../../modules/neverland-mcp/lib/ssrf-safe-fetch.ts。
 *
 * 全部下載成功才會上傳/更新商品——刻意不做部分成功，任何一張圖片下載
 * 失敗、格式不符、超過大小上限，整批直接失敗，不留下「商品只更新了一半
 * 圖片」的中途狀態。
 *
 * 存檔前跟後台上傳一樣會縮小圖片，見 ../../lib/prepare-image.ts。
 */
const attachProductMediaStep = createStep(
  "attach-product-media",
  async (input: AttachProductMediaInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)
    const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)

    const inputHash = hashInput(input.product_id, input.image_urls)

    const [existingOperation] = await service.listMcpBatchOperations({
      batch_id: input.batch_id,
    })

    if (existingOperation) {
      if (existingOperation.input_hash !== inputHash) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "這個 batch_id 已經用過，且帶的內容跟上次不一樣——請換一個新的 batch_id"
        )
      }

      return new StepResponse<AttachProductMediaResult>({
        batch_id: input.batch_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        product_id: input.product_id,
        attached_count:
          existingOperation.status === "completed"
            ? input.image_urls.length
            : 0,
        errors: fromJsonArray<string>(existingOperation.failed_items),
      })
    }

    const [operation] = await service.createMcpBatchOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        batch_id: input.batch_id,
        type: "product_media_attach",
        status: "committing",
        input_hash: inputHash,
        started_at: new Date(),
      },
    ])

    const errors: string[] = []

    if (!input.image_urls.length) {
      errors.push("沒有帶任何圖片網址")
    }

    if (input.image_urls.length > MAX_IMAGES_PER_PRODUCT) {
      errors.push(
        `單次最多附加 ${MAX_IMAGES_PER_PRODUCT} 張圖片，這次有 ${input.image_urls.length} 張`
      )
    }

    const [existingProduct] = await productModule.listProducts({
      id: [input.product_id],
    })

    if (!existingProduct) {
      errors.push(`找不到商品 id「${input.product_id}」`)
    }

    const downloads = errors.length
      ? []
      : await Promise.all(input.image_urls.map((url) => fetchImageSafely(url)))

    downloads.forEach((result, index) => {
      if (!result.ok) {
        errors.push(`圖片網址「${input.image_urls[index]}」：${result.reason}`)
      }
    })

    if (errors.length) {
      await service.updateMcpBatchOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_count: 1,
          failed_items: toJsonArray(errors),
          completed_at: new Date(),
        },
      })

      return new StepResponse<AttachProductMediaResult>({
        batch_id: input.batch_id,
        status: "failed",
        product_id: input.product_id,
        attached_count: 0,
        errors,
      })
    }

    const successfulDownloads = downloads.filter(
      (result): result is Extract<(typeof downloads)[number], { ok: true }> =>
        result.ok
    )

    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    const images: ImageFile[] = []
    for (const { filename, mime, buffer } of successfulDownloads) {
      images.push(
        await prepareImage({ filename, mimeType: mime, buffer }, logger)
      )
    }

    const { result: uploadedFiles } = await uploadFilesWorkflow(container).run({
      input: {
        files: images.map((image) => ({
          filename: image.filename,
          mimeType: image.mimeType,
          content: image.buffer.toString("base64"),
          access: "public",
        })),
      },
    })

    await updateProductsWorkflow(container).run({
      input: {
        products: [
          {
            id: input.product_id,
            images: uploadedFiles.map((file) => ({ url: file.url })),
          },
        ],
      },
    })

    await service.updateMcpBatchOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        update_count: 1,
        updated_product_ids: toJsonArray([input.product_id]),
        completed_at: new Date(),
      },
    })

    return new StepResponse<AttachProductMediaResult>({
      batch_id: input.batch_id,
      status: "completed",
      product_id: input.product_id,
      attached_count: uploadedFiles.length,
      errors: [],
    })
  }
)

export const attachProductMediaWorkflow = createWorkflow(
  "attach-product-media",
  (input: AttachProductMediaInput) => {
    const result = attachProductMediaStep(input)
    return new WorkflowResponse(result)
  }
)
