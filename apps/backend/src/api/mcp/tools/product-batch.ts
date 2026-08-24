import { commitProductBatchWorkflow } from "../../../workflows/neverland-mcp/commit-product-batch"
import { prepareProductBatchWorkflow } from "../../../workflows/neverland-mcp/prepare-product-batch"
import { generateBatchId } from "../../../modules/neverland-mcp/lib/tokens"
import type { McpToolDefinition } from "./types"

const VARIANT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    sku: { type: "string" },
    options: { type: "object", additionalProperties: { type: "string" } },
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
    inventory_quantity: { type: "number" },
  },
  required: ["title", "sku", "options", "prices"],
}

const ITEM_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["create", "update"] },
    id: { type: "string" },
    handle: { type: "string" },
    title: { type: "string" },
    description: { type: "string" },
    category_ids: { type: "array", items: { type: "string" } },
    collection_id: { type: "string" },
    sales_channel_ids: { type: "array", items: { type: "string" } },
    metadata: { type: "object" },
    variants: { type: "array", items: VARIANT_SCHEMA },
  },
  required: ["action"],
}

export const productBatchTools: McpToolDefinition[] = [
  {
    name: "prepare_product_batch",
    description:
      "驗證一批商品資料（新增或更新），不寫入資料庫。回傳每一筆會被 CREATE／" +
      "UPDATE／SKIP／ERROR，以及整批的錯誤/警告清單，供使用者確認後再呼叫" +
      "commit_product_batch。這一版不支援上架公開（一律建立為 draft）與圖片。",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { items: { type: "array", items: ITEM_SCHEMA } },
      required: ["items"],
    },
    handler: async (args, { container }) => {
      const { result } = await prepareProductBatchWorkflow(container).run({
        input: { items: args.items as never },
      })

      return result
    },
  },
  {
    name: "commit_product_batch",
    description:
      "實際建立/更新 prepare_product_batch 驗證過的商品批次。務必先呼叫" +
      "prepare_product_batch 並讓使用者確認過內容。batch_id 是冪等鍵——" +
      "省略時會自動產生一個新的；重送同一個 batch_id 帶同樣的內容不會重複建立商品。",
    annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false },
    inputSchema: {
      type: "object",
      properties: {
        items: { type: "array", items: ITEM_SCHEMA },
        batch_id: { type: "string" },
      },
      required: ["items"],
    },
    handler: async (args, { container, auth }) => {
      const { result } = await commitProductBatchWorkflow(container).run({
        input: {
          items: args.items as never,
          batch_id: (args.batch_id as string) ?? generateBatchId(),
          connection_id: auth.connectionId,
          user_id: auth.userId,
        },
      })

      return result
    },
  },
]
