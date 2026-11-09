/**
 * 用「訂單編號 + 當初結帳用的 email」反查一筆還沒被認領的訪客訂單，供
 * `workflows/lookup-order-for-transfer.ts` 使用。
 *
 * ## 為什麼不能直接用 metadata 過濾查詢
 *
 * `FilterableOrderProps`（@medusajs/types/dist/order/common.d.ts）只開放
 * `id`／`sales_channel_id`／`customer_id`／`region_id`／`created_at`／
 * `updated_at` 這幾個固定欄位，**不支援**對 `metadata`（`order_code` 存在
 * 這裡）做過濾——已直接讀過這個型別定義確認，不是猜的。
 *
 * 解法比照這個專案已經驗證過的作法（見
 * workflows/ecpay/get-order-by-merchant-trade-no.ts 的完整說明：那裡是用
 * `provider_id`＋`created_at` 時間窗把候選集合縮小，再在記憶體裡比對一個
 * 查不到的欄位）：`order_code` 的格式是 `NL<西元年月日>-<6碼亂數>`
 * （見 assign-order-code.ts），日期部分本來就決定了台北時區的哪一個日曆天
 * 建立的——直接用 `created_at` 落在那一天的時間窗查一批候選訂單（一天的
 * 訂單量，不是全表掃描），記憶體裡比對 `metadata.order_code` 是否相符。
 *
 * ## 為什麼查 customer 用 "customer.*" 萬用字元，不要求單一欄位
 *
 * `send-order-confirmation.ts` 已經證實 `customer.*` 這種整包關聯的寫法能
 * 正確運作；`get-order-by-merchant-trade-no.ts` 的檔頭說明則記錄了
 * `query.graph()` 在「混合點名底層多張表各自才有的欄位」時會回傳沒有正確
 * 合併過的資料（那次踩到的是 items 底下 OrderItem／OrderLineItem 兩張表）。
 * 沒有直接證據顯示單獨要 `customer.has_account` 這種單一巢狀欄位一定安全，
 * 為了不重蹈覆轍，這裡沿用已經證實可行的萬用字元寫法，不省那幾個位元組。
 */

import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { CODE_ALPHABET, CODE_LENGTH } from "./assign-order-code"

export type LookupOrderForTransferInput = {
  orderCode: string
  email: string
}

const ORDER_CODE_PATTERN = new RegExp(
  `^NL\\d{8}-[${CODE_ALPHABET}]{${CODE_LENGTH}}$`,
)

export function isValidOrderCodeFormat(orderCode: string): boolean {
  return ORDER_CODE_PATTERN.test(orderCode)
}

/**
 * 訂單編號在畫面上一律帶著開頭的 `#` 顯示（訂單記錄表格、訂單確認頁），
 * 會員從畫面複製貼上時很自然會把 `#` 一起帶進來——這裡在驗證格式之前
 * 先去掉這個純顯示用的字元，不然每個從畫面複製過來的編號都會被判定成
 * 格式不合法，回報「找不到訂單」但其實編號本身是對的。
 */
export function normalizeOrderCode(rawOrderCode: string): string {
  return rawOrderCode.trim().toUpperCase().replace(/^#/, "")
}

/**
 * 把 `NL<YYYY><MM><DD>-...` 的日期部分換算成台北時區那個日曆天在 UTC 下的
 * 起訖時間。台灣沒有日光節約時間，UTC+8 固定不變，用帶時區偏移量的 ISO
 * 字串直接建構 Date 即可，不需要額外的時區函式庫。
 */
export function getTaipeiDayWindow(
  orderCode: string,
): { gte: Date; lt: Date } | null {
  const match = /^NL(\d{4})(\d{2})(\d{2})-/.exec(orderCode)
  if (!match) {
    return null
  }

  const [, year, month, day] = match
  const gte = new Date(`${year}-${month}-${day}T00:00:00+08:00`)
  if (Number.isNaN(gte.getTime())) {
    return null
  }
  const lt = new Date(gte.getTime() + 24 * 60 * 60 * 1000)

  return { gte, lt }
}

type OrderCandidate = {
  id: string
  email: string | null
  status: string
  metadata: Record<string, unknown> | null
  customer?: { has_account?: boolean } | null
}

/**
 * 回傳 `order_id`，只有在下面四個條件同時成立時：格式合法、剛好一筆
 * order_code 相符、email 跟訂單當初的 email 相符（不分大小寫/去頭尾空白）、
 * 訂單還沒被取消、而且訂單目前的顧客還沒有登入身分（`has_account===false`，
 * 也就是還沒被認領過）。任何一個條件不成立都回傳 `null`，不區分「編號錯」
 * 「email 錯」「已經被認領過」——呼叫端要用同一句非列舉式訊息回應。
 */
export const lookupOrderForTransferStep = createStep(
  "lookup-order-for-transfer",
  async (input: LookupOrderForTransferInput, { container }) => {
    const normalizedCode = normalizeOrderCode(input.orderCode)
    const normalizedEmail = input.email.trim().toLowerCase()

    if (!isValidOrderCodeFormat(normalizedCode)) {
      return new StepResponse<string | null>(null)
    }

    const window = getTaipeiDayWindow(normalizedCode)
    if (!window) {
      return new StepResponse<string | null>(null)
    }

    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const { data: orders } = await query.graph({
      entity: "order",
      fields: ["id", "email", "status", "metadata", "customer.*"],
      filters: {
        created_at: {
          $gte: window.gte.toISOString(),
          $lt: window.lt.toISOString(),
        },
      },
    })

    const matches = (orders as OrderCandidate[]).filter(
      (order) => order.metadata?.order_code === normalizedCode,
    )

    if (matches.length !== 1) {
      return new StepResponse<string | null>(null)
    }

    const [order] = matches

    const emailMatches =
      (order.email ?? "").trim().toLowerCase() === normalizedEmail
    const isUnclaimedGuestOrder = order.customer?.has_account === false
    const isNotCancelled = order.status !== "canceled"

    if (!emailMatches || !isUnclaimedGuestOrder || !isNotCancelled) {
      return new StepResponse<string | null>(null)
    }

    return new StepResponse<string | null>(order.id)
  },
)
