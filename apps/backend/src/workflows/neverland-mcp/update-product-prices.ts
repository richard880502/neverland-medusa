import { createHash } from "node:crypto"

import { updateProductVariantsWorkflow } from "@medusajs/core-flows"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type { IProductModuleService, IStoreModuleService } from "@medusajs/framework/types"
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

export type UpdateProductPricesVariantInput = {
  variant_id: string
  prices: Array<{ amount: number; currency_code: string }>
}

export type UpdateProductPricesInput = {
  batch_id: string
  connection_id: string
  user_id: string
  variants: UpdateProductPricesVariantInput[]
}

export type UpdateProductPricesResult = {
  batch_id: string
  status: "completed" | "failed"
  update_count: number
  updated_product_ids: string[]
  failed_items: Array<{ variant_id: string; errors: string[] }>
}

function hashInput(variants: UpdateProductPricesVariantInput[]): string {
  return createHash("sha256").update(JSON.stringify(variants)).digest("hex")
}

/**
 * `update_product_prices` 的核心。跟 publish-products.ts 同一個骨架：
 * 冪等檢查 → 針對即時資料驗證幣別/金額 → 呼叫官方
 * updateProductVariantsWorkflow。幣別驗證要帶 `relations:
 * ["supported_currencies"]`——這正是這個 session 在 prepare-product-batch.ts
 * 修過的坑，沒帶這個 config `supported_currencies` 永遠是空陣列。
 */
const updateProductPricesStep = createStep(
  "update-product-prices",
  async (input: UpdateProductPricesInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)
    const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
    const storeModule = container.resolve<IStoreModuleService>(Modules.STORE)

    const inputHash = hashInput(input.variants)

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

      return new StepResponse<UpdateProductPricesResult>({
        batch_id: input.batch_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        update_count: existingOperation.update_count,
        updated_product_ids: fromJsonArray<string>(
          existingOperation.updated_product_ids
        ),
        failed_items: fromJsonArray<{ variant_id: string; errors: string[] }>(
          existingOperation.failed_items
        ),
      })
    }

    const [operation] = await service.createMcpBatchOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        batch_id: input.batch_id,
        type: "product_price_update",
        status: "committing",
        input_hash: inputHash,
        started_at: new Date(),
      },
    ])

    const [store] = await storeModule.listStores(
      {},
      { relations: ["supported_currencies"] }
    )
    const allowedCurrencyCodes = new Set(
      (store?.supported_currencies ?? []).map((c) => c.currency_code)
    )

    const variantIds = input.variants.map((v) => v.variant_id)
    const existingVariants = await productModule.listProductVariants({
      id: variantIds,
    })
    const existingVariantIds = new Set(existingVariants.map((v) => v.id))

    const failedItems: Array<{ variant_id: string; errors: string[] }> = []

    for (const variant of input.variants) {
      const errors: string[] = []

      if (!existingVariantIds.has(variant.variant_id)) {
        errors.push(`找不到 variant id「${variant.variant_id}」`)
      }

      if (!variant.prices.length) {
        errors.push("沒有帶任何價格")
      }

      for (const price of variant.prices) {
        if (!allowedCurrencyCodes.has(price.currency_code)) {
          errors.push(`幣別「${price.currency_code}」不是這個商店支援的幣別`)
        }
        if (!Number.isFinite(price.amount) || price.amount < 0) {
          errors.push(`價格金額不合法：${price.amount}`)
        }
      }

      if (errors.length) {
        failedItems.push({ variant_id: variant.variant_id, errors })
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

      return new StepResponse<UpdateProductPricesResult>({
        batch_id: input.batch_id,
        status: "failed",
        update_count: 0,
        updated_product_ids: [],
        failed_items: failedItems,
      })
    }

    const updated = await updateProductVariantsWorkflow(container).run({
      input: {
        product_variants: input.variants.map((variant) => ({
          id: variant.variant_id,
          prices: variant.prices,
        })),
      },
    })

    const updatedProductIds = Array.from(
      new Set(
        updated.result
          .map((variant) => variant.product_id)
          .filter((id): id is string => Boolean(id))
      )
    )

    await service.updateMcpBatchOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        update_count: input.variants.length,
        updated_product_ids: toJsonArray(updatedProductIds),
        completed_at: new Date(),
      },
    })

    return new StepResponse<UpdateProductPricesResult>({
      batch_id: input.batch_id,
      status: "completed",
      update_count: input.variants.length,
      updated_product_ids: updatedProductIds,
      failed_items: [],
    })
  }
)

export const updateProductPricesWorkflow = createWorkflow(
  "update-product-prices",
  (input: UpdateProductPricesInput) => {
    const result = updateProductPricesStep(input)
    return new WorkflowResponse(result)
  }
)
