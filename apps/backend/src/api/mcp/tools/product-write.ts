import { generateBatchId } from "../../../modules/neverland-mcp/lib/tokens"
import { attachProductMediaWorkflow } from "../../../workflows/neverland-mcp/attach-product-media"
import { publishProductsWorkflow } from "../../../workflows/neverland-mcp/publish-products"
import { updateInventoryLevelsMcpWorkflow } from "../../../workflows/neverland-mcp/update-inventory-levels"
import { updateProductPricesWorkflow } from "../../../workflows/neverland-mcp/update-product-prices"
import type { McpToolDefinition } from "./types"

export const productWriteTools: McpToolDefinition[] = [
  {
    name: "publish_products",
    description:
      "把一批商品的狀態改成 published（上架）。Medusa 本身不會擋「variant" +
      " 沒有價格也能 publish」，這個工具自己會檢查每個 variant 至少要有一個" +
      "合法幣別的價格，沒有就整批失敗並回報原因。batch_id 是冪等鍵——省略時" +
      "會自動產生一個新的。",
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        product_ids: { type: "array", items: { type: "string" } },
        batch_id: { type: "string" },
      },
      required: ["product_ids"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await publishProductsWorkflow(container).run({
        input: {
          product_ids: args.product_ids as string[],
          batch_id: (args.batch_id as string) ?? generateBatchId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "update_product_prices",
    description:
      "更新一批 variant 的價格。幣別必須是這個商店支援的幣別，金額必須是" +
      "非負數，否則整批失敗並回報原因。batch_id 是冪等鍵——省略時會自動" +
      "產生一個新的。",
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        variants: {
          type: "array",
          items: {
            type: "object",
            properties: {
              variant_id: { type: "string" },
              prices: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    amount: { type: "number" },
                    currency_code: { type: "string" },
                  },
                  required: ["amount", "currency_code"],
                },
              },
            },
            required: ["variant_id", "prices"],
          },
        },
        batch_id: { type: "string" },
      },
      required: ["variants"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await updateProductPricesWorkflow(container).run({
        input: {
          variants: args.variants as never,
          batch_id: (args.batch_id as string) ?? generateBatchId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "update_inventory_levels",
    description:
      "設定一批 variant 在指定出貨地點的絕對庫存數量（不是增減）。找不到" +
      "現有庫存紀錄時會先建立一筆。batch_id 是冪等鍵——省略時會自動產生" +
      "一個新的。",
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        updates: {
          type: "array",
          items: {
            type: "object",
            properties: {
              inventory_item_id: { type: "string" },
              location_id: { type: "string" },
              stocked_quantity: { type: "number" },
            },
            required: ["inventory_item_id", "location_id", "stocked_quantity"],
          },
        },
        batch_id: { type: "string" },
      },
      required: ["updates"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await updateInventoryLevelsMcpWorkflow(container).run({
        input: {
          updates: args.updates as never,
          batch_id: (args.batch_id as string) ?? generateBatchId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
  {
    name: "attach_product_media",
    description:
      "下載給定的圖片網址、驗證格式與大小後，轉存進商店自己的 storage，" +
      "再把商店自己的網址附加到商品上（不是直接引用原始網址，圖片內容" +
      "會真的複製一份進商店的儲存空間）。只接受 PNG／JPEG／WebP／GIF" +
      "（用檔案內容判斷，不是看網址副檔名），單張圖片上限 10MB，單次最多" +
      "20 張。batch_id 是冪等鍵——省略時會自動產生一個新的。",
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        product_id: { type: "string" },
        image_urls: { type: "array", items: { type: "string" } },
        batch_id: { type: "string" },
      },
      required: ["product_id", "image_urls"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await attachProductMediaWorkflow(container).run({
        input: {
          product_id: args.product_id as string,
          image_urls: args.image_urls as string[],
          batch_id: (args.batch_id as string) ?? generateBatchId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })
      return result
    },
  },
]
