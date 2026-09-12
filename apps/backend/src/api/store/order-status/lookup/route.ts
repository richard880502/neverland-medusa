/**
 * 讓訪客（不需要登入、不需要是會員）用「訂單編號 + 當初結帳用的 email」
 * 直接查詢訂單目前狀態——WordPress 那邊 `[medusa_order_status]` 短代碼的
 * 後端資料來源。
 *
 *   POST /store/order-status/lookup
 *   { "order_code": "NL20260815-X7K2P9", "email": "guest@example.com" }
 *
 * ## 永遠回 200，不區分「編號錯」「email 錯」「查無此單」
 *
 * 跟 /store/order-transfer/lookup 同一個防列舉原則——真正的驗證邏輯在
 * workflows/lookup-order-status.ts，這裡只是把結果原樣回傳。
 *
 * ## 不需要顧客登入
 *
 * 同時知道訂單編號（不公開、猜不到）跟當初結帳 email 的人才查得到結果，
 * 信任層級等同訪客結帳確認頁本身。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { lookupOrderStatusWorkflow } from "../../../../workflows/lookup-order-status"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = req.body as { order_code?: unknown; email?: unknown }

  if (typeof body.order_code !== "string" || typeof body.email !== "string") {
    res.status(200).json({ order: null })
    return
  }

  const { result: order } = await lookupOrderStatusWorkflow(req.scope).run({
    input: { orderCode: body.order_code, email: body.email },
  })

  res.json({ order })
}
