import { createHash } from "node:crypto"

import { updateProductsWorkflow } from "@medusajs/core-flows"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import type { IStoreModuleService, RemoteQueryFunction } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import { hasAtLeastOneAllowedPrice } from "../../modules/neverland-mcp/lib/batch-validation"
import {
  fromJsonArray,
  toJsonArray,
} from "../../modules/neverland-mcp/lib/json-array"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"

export type PublishProductsInput = {
  batch_id: string
  connection_id: string
  user_id: string
  product_ids: string[]
}

export type PublishProductsResult = {
  batch_id: string
  status: "completed" | "failed"
  publish_count: number
  updated_product_ids: string[]
  failed_items: Array<{ product_id: string; errors: string[] }>
}

function hashPublishInput(productIds: string[]): string {
  return createHash("sha256").update(JSON.stringify(productIds)).digest("hex")
}

/**
 * `publish_products` 的核心：跟 commit_product_batch 一樣先做冪等檢查，
 * 再對即時資料重新驗證（Medusa 本身不會擋「variant 沒有價格也能
 * publish」——見 lib/batch-validation.ts 的 hasAtLeastOneAllowedPrice()
 * 說明），最後才呼叫官方的 updateProductsWorkflow 把 status 改成
 * published。重用 McpBatchOperation 這張稽核表（本來就有預留的
 * publish_count 欄位），不新增 model。
 */
const publishProductsStep = createStep(
  "publish-products",
  async (input: PublishProductsInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
    const storeModule = container.resolve<IStoreModuleService>(Modules.STORE)

    const inputHash = hashPublishInput(input.product_ids)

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

      return new StepResponse<PublishProductsResult>({
        batch_id: input.batch_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        publish_count: existingOperation.publish_count,
        updated_product_ids: fromJsonArray<string>(
          existingOperation.updated_product_ids
        ),
        failed_items: fromJsonArray<{ product_id: string; errors: string[] }>(
          existingOperation.failed_items
        ),
      })
    }

    const [operation] = await service.createMcpBatchOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        batch_id: input.batch_id,
        type: "product_publish",
        status: "committing",
        input_hash: inputHash,
        started_at: new Date(),
      },
    ])

    const [store] = await storeModule.listStores(
      {},
      { relations: ["supported_currencies"] }
    )
    const allowedCurrencyCodes = new Set<string>(
      (store?.supported_currencies ?? []).map((c) => c.currency_code)
    )

    const { data: variants } = await query.graph({
      entity: "variants",
      fields: ["id", "product_id", "title", "prices.*"],
      filters: { product_id: input.product_ids },
    })

    const variantsByProduct = new Map<string, typeof variants>()
    for (const variant of variants) {
      const list = variantsByProduct.get(variant.product_id as string) ?? []
      list.push(variant)
      variantsByProduct.set(variant.product_id as string, list)
    }

    const failedItems: Array<{ product_id: string; errors: string[] }> = []

    for (const productId of input.product_ids) {
      const productVariants = variantsByProduct.get(productId) ?? []
      const errors: string[] = []

      if (!productVariants.length) {
        errors.push("找不到這個商品，或這個商品沒有任何 variant")
      }

      for (const variant of productVariants) {
        const variantWithPrices = variant as unknown as {
          title: string
          prices?: Array<{ amount: unknown; currency_code: string }>
        }
        const prices = (variantWithPrices.prices ?? []).map((price) => ({
          amount: Number(price.amount),
          currency_code: price.currency_code,
        }))

        if (
          !hasAtLeastOneAllowedPrice(
            { title: variantWithPrices.title, prices },
            allowedCurrencyCodes
          )
        ) {
          errors.push(
            `variant「${variantWithPrices.title}」沒有任何合法幣別的價格，無法發布`
          )
        }
      }

      if (errors.length) {
        failedItems.push({ product_id: productId, errors })
      }
    }

    if (failedItems.length) {
      await service.updateMcpBatchOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_count: failedItems.length,
          failed_items: toJsonArray(failedItems),
          completed_at: new Date(),
        },
      })

      return new StepResponse<PublishProductsResult>({
        batch_id: input.batch_id,
        status: "failed",
        publish_count: 0,
        updated_product_ids: [],
        failed_items: failedItems,
      })
    }

    await updateProductsWorkflow(container).run({
      input: {
        products: input.product_ids.map((id) => ({
          id,
          status: "published" as const,
        })),
      },
    })

    await service.updateMcpBatchOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        publish_count: input.product_ids.length,
        updated_product_ids: toJsonArray(input.product_ids),
        completed_at: new Date(),
      },
    })

    return new StepResponse<PublishProductsResult>({
      batch_id: input.batch_id,
      status: "completed",
      publish_count: input.product_ids.length,
      updated_product_ids: input.product_ids,
      failed_items: [],
    })
  }
)

export const publishProductsWorkflow = createWorkflow(
  "publish-products",
  (input: PublishProductsInput) => {
    const result = publishProductsStep(input)
    return new WorkflowResponse(result)
  }
)
