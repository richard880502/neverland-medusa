/**
 * 讓已登入的會員用「訂單編號 + 當初結帳用的 email」找回一筆自己想認領的
 * 舊訪客訂單的 order_id，供 WordPress 外掛接著呼叫 Medusa 內建的
 * `POST /store/orders/:id/transfer/request` 用。
 *
 *   POST /store/order-transfer/lookup
 *   { "order_code": "NL20260815-X7K2P9", "email": "guest@example.com" }
 *
 * ## 永遠回 200，不區分「編號錯」「email 錯」「已經被認領過」
 *
 * 這是刻意的防列舉設計，跟這個外掛既有的忘記密碼流程（「若該 Email 已註冊，
 * 重設密碼信將寄出」，不透露帳號是否存在）同一個原則——真正的驗證邏輯在
 * workflows/lookup-order-for-transfer.ts，這裡只是把結果原樣回傳。
 *
 * ## 不需要顧客登入
 *
 * 這個查詢本身跟訪客結帳確認頁是同一個信任層級：只有同時知道訂單編號
 * （不公開、猜不到）跟當初結帳 email 的人才查得到結果。真正需要登入驗證的
 * 是下一步——`request_order_transfer()` 呼叫的官方端點會要求會員自己的
 * bearer token。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { lookupOrderForTransferWorkflow } from "../../../../workflows/lookup-order-for-transfer"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = req.body as { order_code?: unknown; email?: unknown }

  if (typeof body.order_code !== "string" || typeof body.email !== "string") {
    res.status(200).json({ order_id: null })
    return
  }

  const { result: orderId } = await lookupOrderForTransferWorkflow(
    req.scope
  ).run({
    input: { orderCode: body.order_code, email: body.email },
  })

  res.json({ order_id: orderId })
}
