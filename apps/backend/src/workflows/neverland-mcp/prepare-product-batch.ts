import { Modules } from "@medusajs/framework/utils"
import type { IProductModuleService, ISalesChannelModuleService, IStoreModuleService } from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  hashProductBatchInput,
  validateProductBatch,
  type ProductBatchItemInput,
  type ProductBatchValidationResult,
} from "../../modules/neverland-mcp/lib/batch-validation"

export type PrepareProductBatchInput = {
  items: ProductBatchItemInput[]
}

export type PrepareProductBatchResult = ProductBatchValidationResult & {
  input_hash: string
}

/**
 * 純驗證，不寫任何資料——這裡只負責把 validateProductBatch() 需要的
 *「目前資料庫真的有哪些 id」查出來，規則本身在 lib/batch-validation.ts。
 */
const prepareProductBatchStep = createStep(
  "prepare-product-batch",
  async (input: PrepareProductBatchInput, { container }) => {
    const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
    const storeModule = container.resolve<IStoreModuleService>(Modules.STORE)
    const salesChannelModule = container.resolve<ISalesChannelModuleService>(Modules.SALES_CHANNEL)

    const updateIds = input.items
      .filter((item) => item.action === "update" && item.id)
      .map((item) => item.id as string)

    const categoryIds = input.items.flatMap((item) => item.category_ids ?? [])
    const collectionIds = input.items
      .map((item) => item.collection_id)
      .filter((id): id is string => Boolean(id))
    const salesChannelIds = input.items.flatMap(
      (item) => item.sales_channel_ids ?? []
    )

    const [stores, existingProducts, existingCategories, existingCollections, existingSalesChannels] =
      await Promise.all([
        storeModule.listStores({}, { relations: ["supported_currencies"] }),
        updateIds.length
          ? productModule.listProducts({ id: updateIds })
          : Promise.resolve([]),
        categoryIds.length
          ? productModule.listProductCategories({ id: categoryIds })
          : Promise.resolve([]),
        collectionIds.length
          ? productModule.listProductCollections({ id: collectionIds })
          : Promise.resolve([]),
        salesChannelIds.length
          ? salesChannelModule.listSalesChannels({ id: salesChannelIds })
          : Promise.resolve([]),
      ])

    const allowedCurrencyCodes = new Set<string>(
      (stores[0]?.supported_currencies ?? []).map((c) => c.currency_code)
    )

    const validation = validateProductBatch(input.items, {
      allowedCurrencyCodes,
      existingCategoryIds: new Set(existingCategories.map((c) => c.id)),
      existingCollectionIds: new Set(existingCollections.map((c) => c.id)),
      existingSalesChannelIds: new Set(existingSalesChannels.map((c) => c.id)),
      existingProductIds: new Set(existingProducts.map((p) => p.id)),
    })

    const result: PrepareProductBatchResult = {
      ...validation,
      input_hash: hashProductBatchInput(input.items),
    }

    return new StepResponse(result)
  }
)

export const prepareProductBatchWorkflow = createWorkflow(
  "prepare-product-batch",
  (input: PrepareProductBatchInput) => {
    const result = prepareProductBatchStep(input)
    return new WorkflowResponse(result)
  }
)
