import { createProductsWorkflow } from "@medusajs/core-flows"
import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, ProductStatus } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_ERP_SYNC } from "../../modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../../modules/neverland-erp-sync/service"
import { syncStockFromErpWorkflow } from "./sync-stock-from-erp"

export type CreateErpProductDraftsInput = { candidate_ids: string[] }
export type CreateErpProductDraftsResult = { product_ids: string[]; skus: string[] }

const createErpProductDraftsStep = createStep<
  CreateErpProductDraftsInput,
  CreateErpProductDraftsResult,
  undefined
>("create-erp-product-drafts", async (input, { container }) => {
  const service = container.resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
  const candidates = await service.listErpProductCandidates({
    id: input.candidate_ids,
    status: "pending",
  })
  if (!candidates.length) return new StepResponse({ product_ids: [], skus: [] })

  const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
  const [{ data: profiles }, { data: channels }] = await Promise.all([
    query.graph({ entity: "shipping_profile", fields: ["id", "type"] }),
    query.graph({ entity: "sales_channel", fields: ["id", "name"] }),
  ])
  const shippingProfile = profiles.find((profile) => profile.type === "default") ?? profiles[0]
  const salesChannel = channels.find((channel) => channel.name === "Default Sales Channel") ?? channels[0]
  if (!shippingProfile || !salesChannel) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "缺少預設出貨設定或銷售通路，無法建立商品草稿"
    )
  }

  const groups = new Map<string, typeof candidates>()
  for (const candidate of candidates) {
    const group = groups.get(candidate.name) ?? []
    group.push(candidate)
    groups.set(candidate.name, group)
  }
  const { result: products } = await createProductsWorkflow(container).run({
    input: {
      products: [...groups.entries()].map(([name, rows]) => ({
        title: name,
        status: ProductStatus.DRAFT,
        shipping_profile_id: shippingProfile.id,
        sales_channels: [{ id: salesChannel.id }],
        options: [{ title: "Size", values: rows.map((row) => row.size || "單一規格") }],
        variants: rows.map((row) => ({
          title: row.size || "單一規格",
          sku: row.sku,
          manage_inventory: true,
          options: { Size: row.size || "單一規格" },
          prices: row.list_price == null ? [] : [{ amount: row.list_price, currency_code: "twd" }],
        })),
      })),
    },
  })
  const productBySku = new Map<string, string>()
  for (const product of products) {
    for (const variant of product.variants ?? []) {
      if (variant.sku) productBySku.set(variant.sku, product.id)
    }
  }
  for (const candidate of candidates) {
    await service.updateErpProductCandidates({
      selector: { id: candidate.id },
      data: {
        status: "linked",
        linked_product_id: productBySku.get(candidate.sku) ?? null,
        linked_list_price: candidate.list_price,
      },
    })
  }
  const skus = candidates.map((candidate) => candidate.sku)
  await syncStockFromErpWorkflow(container).run({ input: { skus } })
  return new StepResponse({ product_ids: products.map((product) => product.id), skus })
})

export const createErpProductDraftsWorkflow = createWorkflow(
  "create-erp-product-drafts",
  (input: CreateErpProductDraftsInput) => {
    const result = createErpProductDraftsStep(input)
    return new WorkflowResponse(result)
  }
)
