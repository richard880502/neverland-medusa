import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type GetProductPricesInput = {
  product_id: string
}

export type VariantPrices = {
  variant_id: string
  title: string
  sku: string | null
  prices: Array<{ amount: number; currency_code: string }>
}

/**
 * 價格是透過 module link 掛在 variant 底下的（pricing 模組跟 product
 * 模組是分開的），一定要用 query.graph() 才能一次把兩邊 join 起來——這跟
 * order 那個「items.* 不能拆開查」的地雷是不同情境：這裡查的是 variant
 * 自己的關聯，不是同一個 entity 底下兩張底層表混查，沒有已知的欄位解析
 * 問題。
 */
const getProductPricesStep = createStep(
  "get-product-prices",
  async (input: GetProductPricesInput, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const { data: variants } = await query.graph({
      entity: "variants",
      fields: ["id", "title", "sku", "prices.*"],
      filters: { product_id: input.product_id },
    })

    const result: VariantPrices[] = variants.map((variant) => {
      // prices.* 是靠 fields 動態 join 進來的 money 關聯，ProductVariant
      // 的型別宣告裡沒有這個屬性。
      const variantWithPrices = variant as unknown as {
        prices?: Array<{ amount: unknown; currency_code: string }>
      }

      return {
        variant_id: variant.id,
        title: variant.title,
        sku: variant.sku ?? null,
        prices: (variantWithPrices.prices ?? []).map((price) => ({
          amount: Number(price.amount),
          currency_code: price.currency_code,
        })),
      }
    })

    return new StepResponse(result)
  }
)

export const getProductPricesWorkflow = createWorkflow(
  "get-product-prices",
  (input: GetProductPricesInput) => {
    const result = getProductPricesStep(input)
    return new WorkflowResponse(result)
  }
)
