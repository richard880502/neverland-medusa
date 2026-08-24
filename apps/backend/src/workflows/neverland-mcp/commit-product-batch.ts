import { batchProductsWorkflow } from "@medusajs/core-flows"
import { MedusaError } from "@medusajs/framework/utils"
import type {
  CreateProductWorkflowInputDTO,
  UpdateProductWorkflowInputDTO,
} from "@medusajs/framework/types"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_MCP } from "../../modules/neverland-mcp"
import {
  hashProductBatchInput,
  type ProductBatchItemInput,
  type ProductBatchVariantInput,
} from "../../modules/neverland-mcp/lib/batch-validation"
import { fromJsonArray, toJsonArray } from "../../modules/neverland-mcp/lib/json-array"
import type NeverlandMcpModuleService from "../../modules/neverland-mcp/service"
import { prepareProductBatchWorkflow } from "./prepare-product-batch"

export type CommitProductBatchInput = {
  batch_id: string
  connection_id: string
  user_id: string
  items: ProductBatchItemInput[]
}

export type CommitProductBatchResult = {
  batch_id: string
  status: "completed" | "failed"
  create_count: number
  update_count: number
  failed_count: number
  created_product_ids: string[]
  updated_product_ids: string[]
  failed_items: Array<{ index: number; errors: string[] }>
}

function toProductOptions(variants: ProductBatchVariantInput[]) {
  const optionValues = new Map<string, Set<string>>()

  for (const variant of variants) {
    for (const [optionTitle, value] of Object.entries(variant.options)) {
      if (!optionValues.has(optionTitle)) {
        optionValues.set(optionTitle, new Set())
      }
      optionValues.get(optionTitle)?.add(value)
    }
  }

  return Array.from(optionValues.entries()).map(([title, values]) => ({
    title,
    values: Array.from(values),
  }))
}

/**
 * commit_product_batch 的核心：先做冪等檢查，再對目前資料庫狀態重新驗證
 * 一次（避免 prepare 跟 commit 之間資料庫狀態已經變了），最後才真的呼叫
 * Medusa 官方的 batchProductsWorkflow 寫入——這個 workflow 本身不直接寫
 * product 資料，寫入完全交給官方 workflow 處理。
 *
 * 故意不支援 publish／圖片／庫存數量寫入：這些屬於 issue 的 Phase 3，這裡
 * 建立的商品一律是 draft，images 欄位在驗證階段已經被忽略。
 */
const commitProductBatchStep = createStep(
  "commit-product-batch",
  async (input: CommitProductBatchInput, { container }) => {
    const service =
      container.resolve<NeverlandMcpModuleService>(NEVERLAND_MCP)

    const inputHash = hashProductBatchInput(input.items)

    const [existingOperation] = await service.listMcpBatchOperations({
      batch_id: input.batch_id,
    })

    if (existingOperation) {
      if (existingOperation.input_hash !== inputHash) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "這個 batch_id 已經用過，且帶的內容跟上次不一樣——批次上架的冪等鍵" +
            "不能重複使用在不同內容上，請換一個新的 batch_id"
        )
      }

      // 同一個 batch_id、同一份內容重送：直接回舊結果，不要再建一次商品。
      return new StepResponse<CommitProductBatchResult>({
        batch_id: input.batch_id,
        status:
          existingOperation.status === "completed" ? "completed" : "failed",
        create_count: existingOperation.create_count,
        update_count: existingOperation.update_count,
        failed_count: existingOperation.failed_count,
        created_product_ids: fromJsonArray<string>(
          existingOperation.created_product_ids
        ),
        updated_product_ids: fromJsonArray<string>(
          existingOperation.updated_product_ids
        ),
        failed_items: fromJsonArray<{ index: number; errors: string[] }>(
          existingOperation.failed_items
        ),
      })
    }

    const [operation] = await service.createMcpBatchOperations([
      {
        connection_id: input.connection_id,
        user_id: input.user_id,
        batch_id: input.batch_id,
        type: "product_batch",
        status: "committing",
        input_hash: inputHash,
        started_at: new Date(),
      },
    ])

    const { result: revalidation } = await prepareProductBatchWorkflow(
      container
    ).run({ input: { items: input.items } })

    const failedItems = revalidation.items
      .filter((item) => item.action === "ERROR")
      .map((item) => ({ index: item.index, errors: item.errors }))

    if (revalidation.errors.length || failedItems.length) {
      await service.updateMcpBatchOperations({
        selector: { id: operation.id },
        data: {
          status: "failed",
          failed_count: failedItems.length,
          failed_items: toJsonArray(failedItems),
          completed_at: new Date(),
        },
      })

      return new StepResponse<CommitProductBatchResult>({
        batch_id: input.batch_id,
        status: "failed",
        create_count: 0,
        update_count: 0,
        failed_count: failedItems.length,
        created_product_ids: [],
        updated_product_ids: [],
        failed_items: failedItems,
      })
    }

    const create: CreateProductWorkflowInputDTO[] = input.items
      .filter((item) => item.action === "create")
      .map((item) => ({
        title: item.title as string,
        handle: item.handle,
        description: item.description,
        category_ids: item.category_ids,
        collection_id: item.collection_id,
        sales_channels: item.sales_channel_ids?.map((id) => ({ id })),
        metadata: item.metadata,
        status: "draft",
        options: toProductOptions(item.variants ?? []),
        variants: (item.variants ?? []).map((variant) => ({
          title: variant.title,
          sku: variant.sku,
          options: variant.options,
          prices: variant.prices,
        })),
      }))

    const update: UpdateProductWorkflowInputDTO[] = input.items
      .filter((item) => item.action === "update")
      .map((item) => ({
        id: item.id as string,
        title: item.title,
        description: item.description,
        category_ids: item.category_ids,
        collection_id: item.collection_id,
        sales_channels: item.sales_channel_ids?.map((id) => ({ id })),
        metadata: item.metadata,
      }))

    const { result: batchResult } = await batchProductsWorkflow(
      container
    ).run({ input: { create, update } })

    const createdIds = (batchResult.created ?? []).map((p) => p.id)
    const updatedIds = (batchResult.updated ?? []).map((p) => p.id)

    await service.updateMcpBatchOperations({
      selector: { id: operation.id },
      data: {
        status: "completed",
        create_count: createdIds.length,
        update_count: updatedIds.length,
        created_product_ids: toJsonArray(createdIds),
        updated_product_ids: toJsonArray(updatedIds),
        completed_at: new Date(),
      },
    })

    return new StepResponse<CommitProductBatchResult>({
      batch_id: input.batch_id,
      status: "completed",
      create_count: createdIds.length,
      update_count: updatedIds.length,
      failed_count: 0,
      created_product_ids: createdIds,
      updated_product_ids: updatedIds,
      failed_items: [],
    })
  }
)

export const commitProductBatchWorkflow = createWorkflow(
  "commit-product-batch",
  (input: CommitProductBatchInput) => {
    const result = commitProductBatchStep(input)
    return new WorkflowResponse(result)
  }
)
