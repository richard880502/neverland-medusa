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
  status: string
  email: string | null
  currency_code: string
  items: EcpayOrderSummaryItem[]
  total: number
  created_at: string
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

export function buildOrderSummaryView(
  order: RawOrderForSummary
): EcpayOrderSummaryView {
  return {
    order_id: order.id,
    display_id: Number(order.display_id),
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
  }
}

/**
 * 找不到訂單（或訂單還在建立中）時回給前台的狀態。
 *
 * 這是真實的競態條件，不是異常：`ReturnURL`（伺服器對伺服器）跟
 * `OrderResultURL`（瀏覽器導回）是綠界分開送的兩個請求，客人的瀏覽器完全
 * 可能比 ReturnURL 的處理更早落地。呼叫端（route）應該把這個狀態視為
 * 「請稍後刷新」，不是 500 錯誤。
 */
export type EcpayOrderByMerchantTradeNoResult =
  | { status: "found"; order: EcpayOrderSummaryView }
  | { status: "pending"; reason: string }
