/**
 * MerchantTradeNo -> Medusa 訂單的比對與白名單轉換邏輯。
 *
 * ## 為什麼需要這個檔案
 *
 * 綠界的 OrderResultURL 是把客人的瀏覽器 POST 導回來，手上只有
 * MerchantTradeNo（跟 TradeAmt、RtnCode 等），沒有 Medusa 的 order id、也沒有
 * payment session id。要讓客人在瀏覽器落地時看到「訂單已成立」，就得反查：
 *
 *   MerchantTradeNo -> payment session -> payment collection -> order
 *
 * 這裡只放**純函式**（格式驗證、session 比對、白名單轉換），真正呼叫
 * payment module / query.graph 的地方在
 * workflows/ecpay/get-order-by-merchant-trade-no.ts 的 step 裡 --
 * 純函式抽出來才能不必真的連資料庫就測到「找不到」「格式怪異」這些分支。
 */

import { resolvePaymentSessionStatus } from "./payment-session-data"

/**
 * 綠界 MerchantTradeNo 的格式：英數字，最長 20 碼（見官方文件與
 * lib/ecpay-aio.ts 的 generateMerchantTradeNo，它產生的值一定符合這個樣式）。
 * 任何不符合的輸入（空字串、超長、含符號）都當成明顯的呼叫端錯誤，直接拒絕，
 * 不必浪費一次資料庫查詢。
 */
const MERCHANT_TRADE_NO_PATTERN = /^[A-Za-z0-9]{1,20}$/

export function isValidMerchantTradeNo(value: unknown): value is string {
  return typeof value === "string" && MERCHANT_TRADE_NO_PATTERN.test(value)
}

/** 用來比對的 payment session 最小形狀（欄位命名照 PaymentSessionDTO） */
export interface MerchantTradeNoLookupSession {
  id: string
  payment_collection_id?: string | null
  data?: Record<string, unknown> | null
}

/**
 * 在一批綠界 session 裡找出 data.merchantTradeNo 相符的那一筆。
 *
 * 注意：這裡比對的是 `merchantTradeNo`（camelCase，無前綴），那是
 * `initiatePayment()` 建立 session 當下就寫進 data 的欄位（見
 * ecpay-payment/service.ts 第 327 行），從結帳一開始就存在。
 *
 * 這跟回呼處理完之後才補寫的 `ecpay_merchant_trade_no`（snake_case，見
 * lib/payment-session-data.ts 與 record-payment-result.ts）是兩個獨立欄位、
 * 不同用途 -- 前者從一開始就在，所以就算 ReturnURL 回呼還沒處理完，這裡一樣
 * 找得到 session（只是還沒有對應的訂單，由呼叫端判斷為「處理中」）。
 */
export function findSessionByMerchantTradeNo(
  sessions: MerchantTradeNoLookupSession[],
  merchantTradeNo: string
): MerchantTradeNoLookupSession | undefined {
  return sessions.find(
    (session) => session.data?.merchantTradeNo === merchantTradeNo
  )
}

/**
 * 綠界的回呼是否已經明確判定這筆付款失敗（`data.failed === true`，見
 * workflows/ecpay/record-payment-result.ts 寫入的欄位)。純函式抽出來，
 * 跟 findSessionByMerchantTradeNo 一樣不用連資料庫就測得到。
 */
export function isFailedSession(
  session: MerchantTradeNoLookupSession | undefined
): boolean {
  return session?.data?.failed === true
}

/**
 * 付款失敗時給前台顯示的說明文字。優先用綠界回呼帶回來的 RtnMsg
 * （人類可讀的失敗原因，例如「授權失敗」），沒有的話退回通用文字。
 */
export function getFailureReason(
  session: MerchantTradeNoLookupSession | undefined
): string {
  const rtnMsg = session?.data?.ecpay_rtn_msg

  return typeof rtnMsg === "string" && rtnMsg
    ? `付款失敗：${rtnMsg}`
    : "付款失敗，請重新嘗試結帳或改用其他付款方式。"
}

/** 給前台確認頁用的單筆商品明細，只列白名單欄位 */
export interface EcpayOrderSummaryItem {
  product_title: string | null
  variant_title: string | null
  quantity: number
  unit_price: number
}

/**
 * 給前台確認頁用的白名單欄位。
 *
 * 刻意**不**包含：收件地址、付款方式細節（卡號末四碼等）、CheckMacValue、
 * MerchantID，以及 payment session id / payment collection id 等內部識別碼 --
 * 這些對「顯示訂單確認頁」都沒有必要，多回傳只是擴大暴露面（跟
 * get-payment-info.ts 的白名單原則一致）。
 */
export interface EcpayOrderSummaryView {
  order_id: string
  display_id: number
  /**
   * 對外顯示用的訂單編號（「日期 + 隨機碼」格式，見
   * workflows/steps/assign-order-code.ts）——前台一律顯示這個，不要顯示
   * `display_id`（那是資料庫自增序列，依序遞增會洩漏訂單量）。
   * `order.placed` 事件的 subscriber 一定會先產生這個值，理論上不會缺，
   * 缺的話 fallback 回 display_id 只是保底，不應該真的走到。
   */
  order_code: string
  status: string
  email: string | null
  currency_code: string
  items: EcpayOrderSummaryItem[]
  total: number
  created_at: string
  /**
   * 訂單的付款狀態，值比照 Medusa 的 Order.payment_status（"not_paid"／
   * "awaiting"／"authorized"）。ATM／CVS／BARCODE 訂單在真正繳費完成前會是
   * "awaiting"——前台確認頁要用這個欄位判斷該顯示「訂單確認」還是
   * 「請完成付款＋繳費資訊」，不能只看 status 找到訂單就當作已經付款。
   *
   * ⚠️ 這個欄位是從 session 的 data 自己算出來的（見下面
   * resolveOrderPaymentStatus），**不是**直接讀 query.graph() 查回來的
   * `order.payment_status`——這是在真實 staging 環境用真的 ATM 結帳測過
   * 才發現的地雷：Medusa 的 order.payment_status 其實是計算欄位（見
   * node_modules/@medusajs/core-flows/dist/order/utils/aggregate-status.js
   * 的 getLastPaymentStatus()，要吃 payment_collections 關聯資料現算），
   * 對 entity: "order" 頂層查詢直接點名 "payment_status" 這個欄位名稱
   * 並不會觸發這個計算，只會拿到 undefined，讓當時 `?? "not_paid"` 的
   * fallback 把所有訂單都蓋成 "not_paid"（包括明明已經是 awaiting 的訂單）。
   * 這裡改成用同一顆 session 的 data 直接判斷，跟 authorizePayment() 判斷
   * pending_authorization 用的是同一個來源、同一套邏輯，不會再對不上。
   */
  payment_status: string
  /** 綠界付款方式（Credit／ATM／CVS／BARCODE），null 代表查不到對應 session */
  payment_method: string | null
  is_async: boolean
  /** 非同步付款的繳費資訊（虛擬帳號／繳費代碼／條碼＋期限），還沒取號成功時是 null */
  payment_info: Record<string, unknown> | null
}

/**
 * query.graph 撈回來的 order 形狀（只列這裡用得到的欄位）。
 *
 * display_id 故意寫成 `number | string`：直接對 `entity: "order"` 查詢時，
 * DTO 型別把它宣告成 `String`（見 @medusajs/order/dist/schema/index.js 的
 * `Order.display_id: String`），這欄位底層是 bigint 的 autoincrement，
 * node-pg 對 bigint 預設回傳字串以避免精度遺失 -- 跟 total／quantity／
 * unit_price 這些數字欄位可能是字串是同一個原因，一律用 Number() 轉型。
 */
export interface RawOrderForSummary {
  id: string
  display_id: number | string
  metadata?: { order_code?: string | null } | null
  status: string
  email?: string | null
  currency_code: string
  total: number | string
  created_at: string | Date
  items?: Array<{
    product_title?: string | null
    variant_title?: string | null
    quantity: number | string
    unit_price: number | string
  }> | null
}

/**
 * 把 authorizePayment() 判斷的 session 狀態換成 Medusa Order.payment_status
 * 慣用的字串——兩邊要用同一套判斷來源，見 EcpayOrderSummaryView.payment_status
 * 的說明。
 */
function resolveOrderPaymentStatus(
  sessionData: Record<string, unknown>
): string {
  switch (resolvePaymentSessionStatus(sessionData)) {
    case "authorized":
      return "authorized"
    case "pending_authorization":
      return "awaiting"
    default:
      return "not_paid"
  }
}

export function buildOrderSummaryView(
  order: RawOrderForSummary,
  session?: MerchantTradeNoLookupSession
): EcpayOrderSummaryView {
  const sessionData = (session?.data ?? {}) as Record<string, unknown>
  const paymentInfo = sessionData.ecpay_payment_info

  return {
    order_id: order.id,
    display_id: Number(order.display_id),
    order_code: order.metadata?.order_code ?? String(order.display_id),
    status: order.status,
    email: order.email ?? null,
    currency_code: order.currency_code,
    items: (order.items ?? []).map((item) => ({
      product_title: item.product_title ?? null,
      variant_title: item.variant_title ?? null,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
    })),
    total: Number(order.total),
    created_at:
      order.created_at instanceof Date
        ? order.created_at.toISOString()
        : String(order.created_at),
    payment_status: resolveOrderPaymentStatus(sessionData),
    payment_method:
      typeof sessionData.payment_method === "string" ? sessionData.payment_method : null,
    is_async: sessionData.is_async === true,
    payment_info:
      paymentInfo && typeof paymentInfo === "object"
        ? (paymentInfo as Record<string, unknown>)
        : null,
  }
}

/**
 * 找不到訂單時回給前台的狀態，分兩種：
 *
 * - `pending`：真實的競態條件，不是異常——`ReturnURL`（伺服器對伺服器）
 *   跟 `OrderResultURL`（瀏覽器導回）是綠界分開送的兩個請求，客人的瀏覽器
 *   完全可能比 ReturnURL 的處理更早落地。呼叫端（route）應該把這個狀態
 *   視為「請稍後刷新」，不是 500 錯誤。
 * - `failed`：2026-08-18 補上——綠界的回呼已經明確判定這筆付款失敗
 *   （`payment session.data.failed === true`，見
 *   workflows/ecpay/record-payment-result.ts），訂單本來就不會被建立，
 *   之前這裡沒有區分這個狀態，一律當成 `pending`，導致客人重新整理到
 *   天荒地老也不會有結果，畫面卻一直顯示「處理中」。呼叫端要顯示明確的
 *   失敗訊息＋重新結帳的路徑，不能再顯示「請稍後重新整理」。
 */
export type EcpayOrderByMerchantTradeNoResult =
  | { status: "found"; order: EcpayOrderSummaryView }
  | { status: "pending"; reason: string }
  | { status: "failed"; reason: string }
