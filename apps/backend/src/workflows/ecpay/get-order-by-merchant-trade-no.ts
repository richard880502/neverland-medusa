import type { IPaymentModuleService, RemoteQueryFunction } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  buildOrderSummaryView,
  findSessionByMerchantTradeNo,
  getFailureReason,
  isFailedSession,
  isValidMerchantTradeNo,
  type EcpayOrderByMerchantTradeNoResult,
  type MerchantTradeNoLookupSession,
  type RawOrderForSummary,
} from "../../modules/ecpay-payment/lib/order-lookup"
import { ECPAY_PROVIDER_ID } from '../../modules/ecpay-payment/lib/provider-id'

export type GetEcpayOrderByMerchantTradeNoInput = {
  merchantTradeNo: string
}

export type { EcpayOrderByMerchantTradeNoResult } from "../../modules/ecpay-payment/lib/order-lookup"

/**
 * 綠界底下這個 provider 在 Medusa 的 provider_id。
 *
 * 命名規則是 `pp_<模組註冊 id>_<provider 的 static identifier>`：模組在
 * medusa-config.ts 裡註冊的 id 是 "ecpay"（見 payment 模組設定），provider
 * 類別本身的 `static identifier = "ecpay"`（見 ecpay-payment/service.ts），
 * 兩者相接就是 "pp_ecpay_ecpay"。已用 psql 對照過真實資料庫核實過這個值。
 */


/**
 * 綠界從客人送出訂單到 ReturnURL 回呼處理完成，正常是幾秒到頂多幾分鐘的事。
 * 2 小時是非常寬鬆的上限，足夠涵蓋網路延遲與綠界重試，同時避免掃描整個
 * payment_session 資料表 -- 見下方 getOrderByMerchantTradeNoStep 的說明。
 */
const LOOKUP_WINDOW_MS = 2 * 60 * 60 * 1000

/**
 * 第二段查詢用的欄位清單，直接對 `entity: "order"` 頂層查詢（見下方
 * getOrderByMerchantTradeNoStep 開頭的長註解，解釋為什麼一定要是頂層查詢，
 * 不能巢狀穿過 order_payment_collection 查）。
 *
 * items 這裡刻意用 "items.*" 萬用字元，**不能**拆成
 * "items.quantity"／"items.product_title"／... 個別欄位 -- 這是實測證實
 * 的地雷，不是猜的（見下方長註解第 5 點：quantity 來自 OrderItem，
 * product_title／variant_title／unit_price 來自 OrderLineItem，query.graph
 * 一旦同時點名這兩張表各自才有的欄位，就會回傳沒有正確合併過的資料）。
 *
 * 抽成常數的用意：`__tests__/get-order-by-merchant-trade-no.unit.spec.ts`
 * 直接斷言這個陣列的內容，鎖住這個地雷，防止有人以後把它拆回個別欄位。
 *
 * ⚠️ 這裡刻意**不**列 "payment_status"：那是計算欄位（見
 * node_modules/@medusajs/core-flows/dist/order/utils/aggregate-status.js
 * 的 getLastPaymentStatus()），對 entity: "order" 頂層查詢直接點名這個欄位
 * 名稱不會觸發計算，只會拿到 undefined——這是在真實 staging 環境用真的
 * ATM 結帳測過才發現的地雷，不是讀原始碼猜的。付款狀態改成用
 * buildOrderSummaryView() 裡的 session data 自己算（見
 * order-lookup.ts 的 resolveOrderPaymentStatus()），不依賴這裡的查詢欄位。
 */
export const ORDER_SUMMARY_QUERY_FIELDS = [
  "id",
  "display_id",
  "metadata",
  "status",
  "email",
  "currency_code",
  "total",
  "created_at",
  "items.*",
] as const

/**
 * 用綠界的 MerchantTradeNo 反查 Medusa 訂單，給客人瀏覽器從 OrderResultURL
 * 落地時顯示訂單確認頁用。
 *
 * ## 授權模型：merchantTradeNo 本身就是憑證
 *
 * 不需要登入、也不驗證任何 session -- 持有 merchantTradeNo 代表這個人真的在
 * 綠界的付款頁完成（或至少發起）過這筆交易，因為它只會出現在兩個地方：
 *   (a) 綠界導回瀏覽器的 OrderResultURL POST body
 *   (b) 綠界對 ReturnURL 的伺服器對伺服器回呼
 * 這跟 get-payment-info.ts 用 payment session id 當能力憑證是同一種設計，
 * 也類似 WooCommerce 讓客人免登入看 order-received 頁的「order id + key」慣例，
 * 不是安全性倒退。
 *
 * ## 為什麼不能直接用 payment module 的 filter 查 data 欄位
 *
 * `FilterablePaymentSessionProps`（@medusajs/types）沒有開放對 `data` 這個
 * jsonb 欄位做查詢過濾，只能過濾 id / currency_code / amount / provider_id /
 * payment_collection_id / created_at / updated_at / deleted_at 這些固定欄位
 * （已直接讀過 node_modules/@medusajs/types/dist/payment/common.d.ts 確認）。
 * 所以退而求其次：先用 provider_id + created_at 時間窗把候選集合縮小到「最近
 * 2 小時內建立的綠界 session」，再在記憶體裡比對 data.merchantTradeNo --
 * 不是撈全部歷史 session，正常流量下這個時間窗內的 session 數量很小。
 *
 * ## 找 payment_collection -> order 這段，用 module link 不用原始 SQL
 *
 * Medusa 內建的 `OrderPaymentCollection` module link 把 order 與
 * payment_collection 接在一起（見
 * node_modules/@medusajs/link-modules/dist/definitions/order-payment-collection.js）。
 * 這裡照樣用 `ContainerRegistrationKeys.QUERY` 的 `query.graph()`，不寫任何原始
 * SQL、不直接 import DB client（AGENTS.md 明確禁止的做法）。
 *
 * ## 為什麼分成兩次 query.graph，而且 items 一定要用 "items.*"（這裡曾經是 bug，
 * 而且已經實測驗證過，不是只憑讀原始碼猜的）
 *
 * 上一版直接在 `order_payment_collection` entity 上巢狀選欄位一路查到
 * `order.total`、`order.items.product_title`／`variant_title`／`quantity`／
 * `unit_price` 個別列出，結果在真實 staging 環境量到：`items[].quantity`
 * 是 null、`order.total` 誤抓成等於運費的數字，跟資料庫真實值
 * （quantity=1、total=商品+運費）對不上。
 *
 * 資料模型上的背景（讀 node_modules 編譯後原始碼確認）：
 * `@medusajs/order/dist/models/order.js` 的 `Order.items` 是
 * `hasMany(OrderItem)`；`quantity` 這個欄位在 `OrderItem`
 * （`order-item.js`，對應資料庫的 `order_item` 表），`product_title`／
 * `variant_title`／`unit_price` 則在 `OrderItem.item` 指到的
 * `OrderLineItem`（`line-item.js`，對應 `order_line_item` 表，這張表
 * **沒有** `quantity` 欄位）。這跟我們在真實資料庫用 psql 查
 * `order_line_item` 沒有 `quantity`、要查 `order_item.quantity` 完全對得上。
 *
 * 這兩張表在 Store／Admin 官方 API 回應裡是合併成一個攤平的 item 物件
 * （由 `@medusajs/order/dist/utils/transform-order.js` 的 `formatOrder()`
 * 負責合併，`total`／`item_total` 等彙總數字則由 `decorateCartTotals()`
 * 現算，都在 `OrderModuleService` 這一層，不是資料庫欄位）。
 *
 * 本來以為問題只在「巢狀穿過 order_payment_collection 查」，改成直接查
 * `entity: "order"` 頂層應該就會正確 -- **這個假設本身在本機用真的
 * PostgreSQL＋Redis 建一筆訂單實測後證明是錯的**：即使直接查
 * `entity: "order"`，只要 fields 裡個別列出
 * `items.product_title`／`items.variant_title`／`items.quantity`／
 * `items.unit_price`（分屬 OrderItem 與 OrderLineItem 兩張表的欄位混在
 * 一起點名），一樣會拿到 `items[].quantity` 是 undefined、`total` 沒有
 * 正確加總商品金額（只剩運費）。反過來，只要求 `items.quantity`
 * 單一欄位、或用 `items.*` 萬用字元要整個 items 關聯，就一定正確
 * （用 `orderModule.retrieveOrder()` 直接呼叫 module service 也一律正確，
 * 不受欄位怎麼列的影響 -- 問題精確地卡在 `query.graph()` 對「items 底下
 * 混合列出兩張底層表各自才有的欄位」這個情境的欄位解析）。
 *
 * 這是實際跑過的驗證，不是讀原始碼的推論：本機用 docker 開一組乾淨的
 * PostgreSQL 15 + Redis，跑過 `medusa db:migrate`（含 seed），再用
 * `medusa exec` 寫腳本，透過 `Modules.ORDER`／`Modules.PAYMENT`／
 * `ContainerRegistrationKeys.LINK` 建一筆真的 order（商品 1280 元 x 1 +
 * 運費 80 元）、建 payment_collection、用 module link 接起來、建
 * provider_id `"pp_ecpay_ecpay"` 的 payment_session，然後直接呼叫這個
 * workflow，比對過好幾種 fields 組合的實際輸出（包含單一 item、quantity=3
 * 的 item、以及兩個不同商品的多 item 訂單），修好之後三種情境的
 * quantity／unit_price／product_title／variant_title／total 都完全正確。
 *
 * 所以這裡的作法是：
 *   1. 先用 `order_payment_collection` 巢狀查一個保證存在、不需要計算
 *      的欄位 `order.id`（單純 id 欄位的查詢沒有這個問題）。
 *   2. 拿到 order id 之後，第二次 `query.graph()` 直接對 `entity: "order"`
 *      查，其餘頂層欄位（total／display_id／...）個別列出沒問題，但
 *      items 一定要用 `"items.*"` 整包要，不能拆成個別欄位 -- 這是
 *      `ORDER_SUMMARY_QUERY_FIELDS` 這個常數存在的原因，也是
 *      `__tests__/get-order-by-merchant-trade-no.unit.spec.ts` 鎖住的地雷。
 */
const getOrderByMerchantTradeNoStep = createStep(
  "get-order-by-merchant-trade-no",
  async (
    input: GetEcpayOrderByMerchantTradeNoInput,
    { container }
  ): Promise<StepResponse<EcpayOrderByMerchantTradeNoResult>> => {
    if (!isValidMerchantTradeNo(input.merchantTradeNo)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "merchant_trade_no 格式不正確（應為 1-20 碼英數字）"
      )
    }

    const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const sessions = (await paymentModule.listPaymentSessions(
      {
        provider_id: ECPAY_PROVIDER_ID,
        created_at: {
          $gte: new Date(Date.now() - LOOKUP_WINDOW_MS).toISOString(),
        },
      },
      { order: { created_at: "DESC" } }
    )) as unknown as MerchantTradeNoLookupSession[]

    const session = findSessionByMerchantTradeNo(
      sessions,
      input.merchantTradeNo
    )

    // 綠界的回呼已經明確判定這筆付款失敗（見
    // workflows/ecpay/record-payment-result.ts 寫入的 data.failed）--
    // 這種情況訂單本來就不會被建立，要直接回報「失敗」，不能落到下面的
    // pending 分支讓客人以為只是「還在處理中」，見 order-lookup.ts 裡
    // EcpayOrderByMerchantTradeNoResult 的說明。
    if (isFailedSession(session)) {
      return new StepResponse({
        status: "failed",
        reason: getFailureReason(session),
      })
    }

    // 找不到 session：可能是 OrderResultURL 比綠界建立 session 的時間點更早
    // 落地（理論上不會，session 在導去綠界之前就建立了），也可能是超過時間窗、
    // 或本來就是偽造的 merchantTradeNo。一律當成「處理中」而不是報錯 --
    // 讓前台顯示「請稍後重新整理」，而不是嚇到客人。
    if (!session?.payment_collection_id) {
      return new StepResponse({
        status: "pending",
        reason: session
          ? "付款已受理，訂單建立中，請稍後重新整理"
          : "尚未找到對應的付款紀錄，可能還在處理中，請稍後重新整理",
      })
    }

    const { data: orderPaymentCollections } = await query.graph({
      entity: "order_payment_collection",
      fields: ["order.id"],
      filters: { payment_collection_id: session.payment_collection_id },
    })

    const orderId = orderPaymentCollections[0]?.order?.id ?? null

    // ReturnURL 回呼還沒跑完 completeCartAfterPaymentStep 之前，訂單（以及
    // order_payment_collection 這筆連結）根本還不存在 -- 這是最常發生的
    // 「處理中」情境，客人的瀏覽器幾乎一定比伺服器對伺服器的回呼先落地。
    if (!orderId) {
      return new StepResponse({
        status: "pending",
        reason: "付款已受理，訂單建立中，請稍後重新整理",
      })
    }

    // 第二段：直接對 order 模組的頂層 entity 查。ORDER_SUMMARY_QUERY_FIELDS
    // 裡 items 用 "items.*" 整包要，不能拆成個別欄位 -- 已經實測驗證過，
    // 理由見上方檔案開頭的長註解。
    const { data: orders } = await query.graph({
      entity: "order",
      fields: [...ORDER_SUMMARY_QUERY_FIELDS],
      filters: { id: orderId },
    })

    const order = (orders[0] ?? null) as RawOrderForSummary | null

    if (!order) {
      return new StepResponse({
        status: "pending",
        reason: "付款已受理，訂單建立中，請稍後重新整理",
      })
    }

    return new StepResponse({
      status: "found",
      order: buildOrderSummaryView(order, session),
    })
  }
)

export const getEcpayOrderByMerchantTradeNoWorkflow = createWorkflow(
  "get-ecpay-order-by-merchant-trade-no",
  (input: GetEcpayOrderByMerchantTradeNoInput) => {
    const result = getOrderByMerchantTradeNoStep(input)
    return new WorkflowResponse(result)
  }
)
