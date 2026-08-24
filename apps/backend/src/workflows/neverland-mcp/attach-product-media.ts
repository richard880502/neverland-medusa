import { createHash } from "node:crypto"

import { updateProductsWorkflow } from "@medusajs/core-flows"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import {
  fromJsonArray,
  toJsonArray,
} from "../../modules/neverland-mcp/lib/json-array"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

const MAX_IMAGES_PER_PRODUCT = 20
const MAX_URL_LENGTH = 2048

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

function validateImageUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return `不是合法的網址：${url}`
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return `只接受 http/https 網址：${url}`
  }

  if (url.length > MAX_URL_LENGTH) {
    return `網址長度超過上限（${MAX_URL_LENGTH}）：${url}`
  }

  return null
}

/**
 * `attach_product_media` 只做「引用」，不下載轉存——Medusa 的
 * updateProductsWorkflow/batchProductsWorkflow 的 images 欄位本身就只是
 * 存一個 URL 字串，Medusa 伺服器本身從來不會去 fetch 這個網址（整個
 * product/file workflow 原始碼裡沒有任何 fetch/axios/http.get 呼叫），
 * 所以這裡不需要、也不做 SSRF 防護，只做網址格式檢查。如果之後真的需要
 * 「圖片要下載存進自家 MinIO、不依賴來源網址存活」，那是完全不同的一個
 * 工具（要自己刻 SSRF 防護），這輪刻意不做。
 */
const attachProductMediaStep = createStep(
  "attach-product-media",
  async (input: AttachProductMediaInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)
    const productModule = container.resolve(Modules.PRODUCT)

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

    for (const url of input.image_urls) {
      const error = validateImageUrl(url)
      if (error) {
        errors.push(error)
      }
    }

    const [existingProduct] = await productModule.listProducts({
      id: [input.product_id],
    })

    if (!existingProduct) {
      errors.push(`找不到商品 id「${input.product_id}」`)
    }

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

    await updateProductsWorkflow(container).run({
      input: {
        products: [
          {
            id: input.product_id,
            images: input.image_urls.map((url) => ({ url })),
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
      attached_count: input.image_urls.length,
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
