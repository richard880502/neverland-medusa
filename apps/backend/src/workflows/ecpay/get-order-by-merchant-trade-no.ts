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
  isValidMerchantTradeNo,
  type EcpayOrderByMerchantTradeNoResult,
  type MerchantTradeNoLookupSession,
  type RawOrderForSummary,
} from "../../modules/ecpay-payment/lib/order-lookup"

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
const ECPAY_PROVIDER_ID = "pp_ecpay_ecpay"

/**
 * 綠界從客人送出訂單到 ReturnURL 回呼處理完成，正常是幾秒到頂多幾分鐘的事。
 * 2 小時是非常寬鬆的上限，足夠涵蓋網路延遲與綠界重試，同時避免掃描整個
 * payment_session 資料表 -- 見下方 getOrderByMerchantTradeNoStep 的說明。
 */
const LOOKUP_WINDOW_MS = 2 * 60 * 60 * 1000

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
 * 官方 core-flows 自己（例如 capture-payment workflow）也是用 remote query 查
 * entry_point/entity "order_payment_collection" 來反查 order，這裡照同樣的
 * 做法用 `ContainerRegistrationKeys.QUERY` 的 `query.graph()`，不寫任何原始
 * SQL、不直接 import DB client（AGENTS.md 明確禁止的做法）。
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

    const paymentModule = container.resolve(Modules.PAYMENT)
    const query = container.resolve(ContainerRegistrationKeys.QUERY)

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
      fields: [
        "order.id",
        "order.display_id",
        "order.status",
        "order.email",
        "order.currency_code",
        "order.total",
        "order.created_at",
        "order.items.product_title",
        "order.items.variant_title",
        "order.items.quantity",
        "order.items.unit_price",
      ],
      filters: { payment_collection_id: session.payment_collection_id },
    })

    const order = (orderPaymentCollections[0]?.order ??
      null) as RawOrderForSummary | null

    // ReturnURL 回呼還沒跑完 completeCartAfterPaymentStep 之前，訂單（以及
    // order_payment_collection 這筆連結）根本還不存在 -- 這是最常發生的
    // 「處理中」情境，客人的瀏覽器幾乎一定比伺服器對伺服器的回呼先落地。
    if (!order) {
      return new StepResponse({
        status: "pending",
        reason: "付款已受理，訂單建立中，請稍後重新整理",
      })
    }

    return new StepResponse({
      status: "found",
      order: buildOrderSummaryView(order),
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
