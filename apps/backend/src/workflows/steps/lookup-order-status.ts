/**
 * 訪客訂單查詢（「訂單編號 + 當初結帳用的 email」→ 訂單目前狀態），供
 * `workflows/lookup-order-status.ts` 使用。
 *
 * 跟 lookup-order-for-transfer.ts 共用同一套「日期時間窗 + 記憶體比對
 * order_code」的查詢技巧（見該檔案開頭的完整說明——`FilterableOrderProps`
 * 不支援按 metadata 過濾，是直接讀型別定義確認過的，不是猜的），但**故意
 * 不共用同一個 step**：這裡的用途是「不管訂單是不是已經被認領過、是不是
 * 已取消，只要編號+email 對得上就給客人看目前狀態」，跟認領流程「只找
 * 還沒被認領的訪客訂單」的篩選條件本質不同（認領要排除已認領/已取消的
 * 訂單，查詢狀態則兩者都該讓客人看到——「已取消」本身就是一種合法的
 * 狀態顯示）。硬湊成同一個 step 再用參數切換篩選條件，會讓一個已經有
 * 單元測試、正式站在用的認領流程平白多一個分支要顧，不值得。
 *
 * 這裡刻意不排除「已經被認領過」的訂單——即使客人後來把這筆訂單認領到
 * 會員帳號了，一樣可以用當初的訂單編號+email 查到狀態，不應該因為認領
 * 過就查不到。
 *
 * 2026-09-11：額外查一次 ecpay_logistics_order，把超商取貨的語意物流
 * 狀態（已到店／已取件／逾期退回，見
 * modules/ecpay-logistics/lib/status-semantics.ts）一併附上——這類訂單
 * 完全不會有 Medusa 原生的 fulfillment 紀錄（見該檔案開頭的說明），
 * `deriveFulfillmentStatus()` 對這種訂單永遠只會回傳 "not_fulfilled"，
 * 不加這段的話客人在查詢頁上會一直看到「尚未出貨」，即使貨其實已經到
 * 超商很久了。查不到對應物流單（例如走宅配、根本沒有超商物流單）就是
 * `null`，前端據此判斷要不要顯示這個欄位。
 *
 * 2026-09-11：原本「查一次整個台北日曆天的所有訂單明細、記憶體裡篩選」
 * 的成本跟當天訂單總數成正比，不是跟查詢次數成正比——訂單量大時很多不同
 * 來源同時查詢會變成很多次重複的整天訂單掃描（使用者提出的真實並發疑
 * 慮）。改成先用 lib/order-code-day-cache.ts 的 Redis 快取取得（或建立）
 * 當天「order_code → order_id」這個輕量對照表，查到 id 後才另外單筆撈
 * 這一筆訂單的完整明細，把「整天訂單明細」這個貴的查詢頻率從「每次查詢」
 * 降到「每個快取 TTL 週期一次」。
 *
 * 2026-09-11：修正「訂單總計」金額顯示錯誤（使用者原話：「訂單總計的
 * 金額為什麼怪怪的」）——查證分兩層：(1) Medusa 的 order.total 在對應
 * payment_collection 狀態是 "canceled" 時會變成 0，跟商品/運費原本的
 * 金額無關，所以改用 order.subtotal（= item_total + shipping_total -
 * discount_total）當作「訂單總計」顯示，這個欄位不受付款取消影響，一直
 * 是訂單原本的金額；(2) 改用 subtotal 後又發現一個更底層的坑：查
 * `total`／`subtotal` 這兩個計算出來的 BigNumber 欄位時，如果同時查詢
 * `shipping_methods` 這個關聯卻沒有明確帶出 `shipping_methods.amount`
 * 欄位，Medusa 算出來的 total/subtotal 會整個少算一次運費金額（直接拿
 * Medusa 官方 `/store/orders/:id` API 重現過，不是這裡土法煉鋼的
 * query.graph() 特有的問題）——`shipping_methods.amount` 一定要跟
 * `total`／`subtotal` 一起明確列出來查，兩個都要顧到才會拿到正確數字。
 */

import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import { describeLogisticsSemanticStage } from "../../modules/ecpay-logistics/lib/status-semantics"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"

import { isValidOrderCodeFormat, getTaipeiDayWindow } from "./lookup-order-for-transfer"
import { getOrCreateOrderCodeMap } from "./lib/order-code-day-cache"
import {
  deriveFulfillmentStatus,
  derivePaymentStatus,
  deriveProgress,
  formatLogisticsNumber,
  type LogisticsOrderCandidate,
  type OrderCandidate,
  type OrderStatusResult,
} from "./lib/order-status-view"

export type LookupOrderStatusInput = {
  orderCode: string
  email: string
}

/**
 * 只有格式合法、剛好一筆 order_code 相符、email 跟訂單當初的 email 相符
 * （不分大小寫/去頭尾空白）才回傳訂單狀態，否則一律回傳 `null`——不區分
 * 「編號錯」「email 錯」「查無此單」，呼叫端要用同一句非列舉式訊息回應。
 */
export const lookupOrderStatusStep = createStep(
  "lookup-order-status",
  async (input: LookupOrderStatusInput, { container }) => {
    const normalizedCode = input.orderCode.trim().toUpperCase()
    const normalizedEmail = input.email.trim().toLowerCase()

    if (!isValidOrderCodeFormat(normalizedCode)) {
      return new StepResponse<OrderStatusResult | null>(null)
    }

    const window = getTaipeiDayWindow(normalizedCode)
    if (!window) {
      return new StepResponse<OrderStatusResult | null>(null)
    }

    // 2026-09-11：先查（或重建）Redis 快取的「當天 order_code → order_id」
    // 對照表，避免每一次查詢都重新撈整個台北日曆天的訂單明細——見
    // lib/order-code-day-cache.ts 開頭的完整說明（使用者提出的真實並發
    // 疑慮：訂單量大時，很多不同來源同時查詢會變成很多次重複的整天訂單
    // 掃描）。dayKey 直接取自 order_code 的日期前綴（`NL` 後面 8 碼），
    // 跟 getTaipeiDayWindow() 算出的日曆天是同一個。
    const dayKey = normalizedCode.slice(2, 10)
    const orderCodeMap = await getOrCreateOrderCodeMap(
      container,
      dayKey,
      window,
    )
    const orderId = orderCodeMap[normalizedCode]

    if (!orderId) {
      return new StepResponse<OrderStatusResult | null>(null)
    }

    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    // 用 id 單筆撈這一筆訂單的完整明細——比撈整天訂單再篩選便宜很多。
    //
    // 2026-09-11：`shipping_methods.amount` 一定要跟著 `total`／
    // `subtotal` 一起要——直接查證過（真實 staging 訂單資料）：漏了這個
    // 欄位，Medusa 算出來的 total/subtotal 會整個少算一次運費金額（本來
    // total 該是 0、subtotal 該是 1660，漏了 amount 欄位時變成
    // total=-80、subtotal=1580，剛好都少了運費的 80）——只要
    // `shipping_methods` 這個關聯有被選取但沒帶 `amount` 欄位，Medusa 的
    // 訂單金額計算就會靜默算錯，不會噴錯誤，親自用 Medusa 官方
    // `/store/orders/:id` API（不是只有這裡的裸 query.graph()）重現過
    // 同樣的問題，補上 `amount` 後兩邊都正確。
    // `items.*` 要用萬用字元整包要——這個專案已經實測過混著單獨列名
    // OrderItem／OrderLineItem 各自才有的欄位會回傳沒有正確合併過的資料
    // （見 get-order-by-merchant-trade-no.ts 的說明），這裡沿用同一套
    // 安全欄位列法。
    const { data: orders } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "email",
        "status",
        "created_at",
        "currency_code",
        "total",
        "subtotal",
        "metadata",
        "items.*",
        "shipping_methods.name",
        "shipping_methods.amount",
        "payment_collections.status",
        "fulfillments.shipped_at",
        "fulfillments.delivered_at",
        "fulfillments.canceled_at",
      ],
      filters: { id: orderId },
    })

    const [order] = orders as unknown as OrderCandidate[]

    if (!order || order.metadata?.order_code !== normalizedCode) {
      return new StepResponse<OrderStatusResult | null>(null)
    }

    const emailMatches =
      (order.email ?? "").trim().toLowerCase() === normalizedEmail

    if (!emailMatches) {
      return new StepResponse<OrderStatusResult | null>(null)
    }

    const logisticsService =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
    const logisticsOrders = (await logisticsService.listEcpayLogisticsOrders({
      order_id: order.id,
    })) as unknown as LogisticsOrderCandidate[]
    const logisticsOrder = logisticsOrders[0] ?? null
    const logisticsStatus = describeLogisticsSemanticStage(
      logisticsOrder?.semantic_stage ?? null
    )

    const result: OrderStatusResult = {
      order_code: normalizedCode,
      status: order.status,
      fulfillment_status: deriveFulfillmentStatus(order),
      payment_status: derivePaymentStatus(order),
      created_at: order.created_at,
      currency_code: order.currency_code,
      // 2026-09-11：故意用 subtotal，不是 total——直接查證過（真實
      // staging 訂單資料）：Medusa 的 order.total 在對應的
      // payment_collection 狀態是 "canceled" 時會變成 0（即使商品/運費
      // 明細都還在），但 subtotal（= item_total + shipping_total -
      // discount_total）不受這個影響，一直保持訂單原本的金額。這裡的
      // 「訂單總計」對客人來說該顯示「這筆訂單本來多少錢」，不是 Medusa
      // 內部「目前還欠多少」的語意（使用者原話：「訂單總計的金額為什麼
      // 怪怪的」，實測發現 sharmy0131@gmail.com 名下 5 筆已取消訂單裡有
      // 4 筆 total=0，只有付款狀態是 completed（沒有被取消）的那筆
      // total 才等於 subtotal）。
      total: order.subtotal,
      shipping_method: order.shipping_methods?.[0]?.name ?? null,
      logistics_status: logisticsStatus,
      logistics_number: formatLogisticsNumber(
        logisticsOrder?.cvs_payment_no,
        logisticsOrder?.cvs_validation_no
      ),
      pickup_store_name: logisticsOrder?.receiver_store_name ?? null,
      progress: deriveProgress(order, logisticsOrder),
      items: (order.items ?? []).map((item) => ({
        title: item.product_title ?? "",
        variant_title: item.variant_title ?? null,
        thumbnail: item.thumbnail ?? null,
        quantity: item.quantity,
        unit_price: item.unit_price ?? null,
      })),
    }

    return new StepResponse<OrderStatusResult | null>(result)
  },
)
