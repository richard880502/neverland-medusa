import type { IProductModuleService, ISalesChannelModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { getProductInventoryWorkflow } from "../../../workflows/neverland-mcp/get-product-inventory"
import { getProductPricesWorkflow } from "../../../workflows/neverland-mcp/get-product-prices"
import type { McpToolDefinition } from "./types"

export const productTools: McpToolDefinition[] = [
  {
    name: "search_products",
    description: "依標題、handle 或狀態搜尋商品，回傳精簡列表。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string", description: "標題關鍵字（模糊比對）" },
        status: { type: "string", enum: ["draft", "proposed", "published", "rejected"] },
        limit: { type: "number", default: 20 },
        offset: { type: "number", default: 0 },
      },
    },
    handler: async (args, { container }) => {
      const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)

      const filters: Record<string, unknown> = {}
      if (args.q) {
        filters.title = { $ilike: `%${args.q}%` }
      }
      if (args.status) {
        filters.status = args.status
      }

      const products = await productModule.listProducts(filters, {
        take: (args.limit as number | undefined) ?? 20,
        skip: (args.offset as number | undefined) ?? 0,
      })

      return products.map((p) => ({
        id: p.id,
        title: p.title,
        handle: p.handle,
        status: p.status,
        thumbnail: p.thumbnail,
      }))
    },
  },
  {
    name: "get_product",
    description: "取得單一商品的完整資訊（含選項、變體概要）。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { product_id: { type: "string" } },
      required: ["product_id"],
    },
    handler: async (args, { container }) => {
      const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
      const product = await productModule.retrieveProduct(args.product_id as string, {
        relations: ["options", "variants", "categories", "collection"],
      })

      return product
    },
  },
  {
    name: "get_product_variants",
    description: "列出某個商品的所有變體（title、SKU、選項值）。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { product_id: { type: "string" } },
      required: ["product_id"],
    },
    handler: async (args, { container }) => {
      const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
      return productModule.listProductVariants({
        product_id: args.product_id as string,
      })
    },
  },
  {
    name: "get_product_prices",
    description: "取得商品每個變體在各幣別下的價格。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { product_id: { type: "string" } },
      required: ["product_id"],
    },
    handler: async (args, { container }) => {
      const { result } = await getProductPricesWorkflow(container).run({
        input: { product_id: args.product_id as string },
      })
      return result
    },
  },
  {
    name: "get_product_inventory",
    description: "取得商品每個變體在各出貨地點的庫存數量。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { product_id: { type: "string" } },
      required: ["product_id"],
    },
    handler: async (args, { container }) => {
      const { result } = await getProductInventoryWorkflow(container).run({
        input: { product_id: args.product_id as string },
      })
      return result
    },
  },
  {
    name: "list_product_collections",
    description: "列出所有商品 collection。",
    annotations: { readOnlyHint: true },
    inputSchema: { type: "object", properties: {} },
    handler: async (_args, { container }) => {
      const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
      return productModule.listProductCollections({})
    },
  },
  {
    name: "list_product_categories",
    description: "列出所有商品分類。",
    annotations: { readOnlyHint: true },
    inputSchema: { type: "object", properties: {} },
    handler: async (_args, { container }) => {
      const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
      return productModule.listProductCategories({})
    },
  },
  {
    name: "list_sales_channels",
    description: "列出所有銷售渠道。",
    annotations: { readOnlyHint: true },
    inputSchema: { type: "object", properties: {} },
    handler: async (_args, { container }) => {
      const salesChannelModule = container.resolve<ISalesChannelModuleService>(Modules.SALES_CHANNEL)
      return salesChannelModule.listSalesChannels({})
    },
  },
]
