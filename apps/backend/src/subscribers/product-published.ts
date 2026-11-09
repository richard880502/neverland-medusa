import type { Logger, RemoteQueryFunction } from "@medusajs/framework/types"
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ensureProductsInErpWorkflow } from "../workflows/neverland-erp-sync/ensure-products-in-erp"

/**
 * 商品在 Medusa 上架時，順便在 ERP（stockflow-erp）建好對應的 SKU——這樣
 * 訂單真的成立、要同步庫存異動到 ERP 時（見
 * workflows/neverland-erp-sync/sync-order-to-erp.ts），SKU 早就存在，
 * 「ERP 找不到這個 SKU」變成真正的例外情況，不是常態。
 *
 * ## 為什麼訂閱 `product.updated`，不是只接 MCP 的 publish_products 工具
 *
 * 商品上架不是只能透過這個專案的 MCP Agent（`publish_products` 工具，
 * 見 workflows/neverland-mcp/publish-products.ts）——大部分日常商品管理
 * 是透過 Medusa Admin UI 手動操作。`publish_products` 本身也只是呼叫
 * Medusa 核心的 `updateProductsWorkflow`（跟 Admin UI／Store API 完全同一
 * 條路徑），這個 workflow 統一會發出 `product.updated` 事件——訂閱這個
 * 核心事件才能保證不管商品是從哪個入口上架，都會觸發 ERP 同步，不會漏掉
 * Admin UI 直接操作的情況（`flush-wordpress-cache.ts` 已經證實這個事件
 * 可以正常訂閱）。
 *
 * ## 為什麼不嘗試判斷「剛好轉成 published」這個狀態轉換
 *
 * `product.updated` 的 payload 只有 `{ id }`，沒有變更前後的欄位差異
 * （見 node_modules/@medusajs/core-flows 的 update-products workflow）。
 * 與其想辦法比對前後狀態，這裡直接查目前狀態：只要現在是
 * `published` 就呼叫 ERP 的 upsert 端點——ERP 端本身是「已存在就不動」
 * 的 upsert，重複呼叫無害，所以每次已上架商品被編輯都重新呼叫一次是
 * 可以接受的（換來的是不用維護一張額外的「這個 SKU 是不是已經同步過」
 * 狀態表）。
 */
export default async function productPublishedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

  try {
    const { data: products } = await query.graph({
      entity: "product",
      fields: ["id", "title", "status", "variants.sku", "variants.title"],
      filters: { id: data.id },
    })

    const product = products[0]

    if (!product || product.status !== "published") {
      return
    }

    const items: { sku: string; name: string }[] = []

    for (const variant of product.variants ?? []) {
      if (!variant.sku) {
        continue
      }

      items.push({
        sku: variant.sku,
        name: variant.title
          ? `${product.title} - ${variant.title}`
          : product.title,
      })
    }

    if (!items.length) {
      return
    }

    const result = await ensureProductsInErpWorkflow(container).run({
      input: { items },
    })

    if (!result.result.ok) {
      logger.warn(
        `[product-published] 同步商品到 ERP 失敗（product ${data.id}）：` +
          `${result.result.reason}`
      )
    }
  } catch (error) {
    logger.warn(
      `[product-published] 處理商品上架同步時發生錯誤（product ${data.id}）：` +
        `${error instanceof Error ? error.message : String(error)}`
    )
  }
}

export const config: SubscriberConfig = {
  event: "product.updated",
}
