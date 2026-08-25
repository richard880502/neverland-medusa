import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  ensureProductsInErp,
  type ErpEnsureProductItem,
} from "../../modules/neverland-erp-sync/lib/erp-client"

export type EnsureProductsInErpInput = {
  items: ErpEnsureProductItem[]
}

export type EnsureProductsInErpResult =
  | { ok: true; created: string[]; alreadyExisted: string[] }
  | { ok: false; reason: string }

/**
 * 確保一批 SKU 在 ERP（stockflow-erp）裡存在，不存在就用最基本欄位
 * （sku／name）建立。ERP 端是 upsert、已存在就完全不覆蓋
 * （見 stockflow-erp `app/api/integrations/medusa/products/route.ts`），
 * 所以這裡不需要自己的冪等表——重複呼叫無害，失敗也只是記 log，不接
 * 排程重試：下次這個商品被編輯、`product.updated` 事件再觸發一次
 * （見 subscribers/product-published.ts）就會自動補上，這是可以接受的
 * 最終一致性，不值得為了「商品上架同步」這種錦上添花的操作另外蓋一張
 * 稽核表。
 */
const ensureProductsInErpStep = createStep(
  "ensure-products-in-erp",
  async (
    input: EnsureProductsInErpInput,
    { container }
  ): Promise<StepResponse<EnsureProductsInErpResult>> => {
    if (!input.items.length) {
      return new StepResponse({ ok: true, created: [], alreadyExisted: [] })
    }

    const result = await ensureProductsInErp(container, input.items)

    if (!result.ok) {
      return new StepResponse({ ok: false, reason: result.reason })
    }

    return new StepResponse({
      ok: true,
      created: result.created,
      alreadyExisted: result.alreadyExisted,
    })
  }
)

export const ensureProductsInErpWorkflow = createWorkflow(
  "ensure-products-in-erp",
  (input: EnsureProductsInErpInput) => {
    const result = ensureProductsInErpStep(input)
    return new WorkflowResponse(result)
  }
)
