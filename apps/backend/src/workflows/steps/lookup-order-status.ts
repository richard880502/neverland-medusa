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

export type LookupOrderStatusInput = {
  orderCode: string
  email: string
}

export type OrderStatusItem = {
  title: string
  variant_title: string | null
  thumbnail: string | null
  quantity: number
  unit_price: number | null
}

export type OrderStatusResult = {
  order_code: string
  status: string
  fulfillment_status: string
  payment_status: string
  created_at: string
  currency_code: string
  total: number
  shipping_method: string | null
  items: OrderStatusItem[]
  /**
   * 超商取貨的語意物流狀態中文說明（例如「已到店（已出貨）」），沒有
   * 對應的物流單（例如走宅配）就是 null。見本檔案開頭 2026-09-11 的說明。
   */
  logistics_status: string | null
  /**
   * 2026-09-21：使用者反映客人端的物流資訊「其實也需要物流編號」——
   * 在這之前，訂單查詢頁只顯示語意化的進度（例如「已到店」），完全沒有
   * 客人能拿去跟超商核對／查詢的實際憑證號碼，後台的「綠界物流資訊」
   * widget 一直都看得到（`ecpay_logistics_order.cvs_payment_no`），只是
   * 沒有透過這支查詢一併帶給客人。`cvs_payment_no` 是綠界官方文件
   * （ECPay/ECPay-API-Skill guides/06-logistics-domestic.md）裡的
   * 「寄貨編號」，不是 `all_pay_logistics_id` 那個綠界內部的物流交易
   * 編號——兩者意義不同，這裡刻意只給對客人有意義的那一個。
   *
   * 2026-09-21（同日修正）：一開始只放了 `cvs_payment_no`，使用者拿正式站
   * 的真實畫面截圖比對，發現「太短了，應該更長」——查證後確認：7-ELEVEN
   * （UNIMARTC2C）的完整物流編號其實是 `cvs_payment_no` 後面再接
   * `cvs_validation_no`（驗證碼，官方文件註明只有 7-ELEVEN 才有這個欄位),
   * 兩段合在一起才是消費者/門市實際核對用的完整號碼。其他超商（全家/
   * 萊爾富/OK)沒有 `cvs_validation_no` 這個欄位，維持只顯示
   * `cvs_payment_no` 本身。見 formatLogisticsNumber()。沒有物流單、或
   * 綠界還沒建單成功（這兩個欄位都要等建單 API 回應才會有)就是 null。
   *
   * 2026-09-22（再次修正——這次是直接拿真實 API 回應驗證過，不是猜的）：
   * 一開始接兩段時中間留了一個空白（"D8836193 8931"），格式只是照著使用者
   * 給的一張截圖的視覺長度猜的。實際呼叫 ECPay 官方
   * `/Helper/QueryLogisticsTradeInfo/V5` 查詢 API 之後，發現回應裡本來就
   * 有一個 `ShipmentNo` 欄位，值剛好就是 `CVSPaymentNo` 跟
   * `CVSValidationNo` **直接相接、中間完全沒有分隔符**（例如
   * "D88398676712"，對應 CVSPaymentNo=D8839867、CVSValidationNo=6712)
   * ——這是綠界自己算出來的權威格式，不是我們自己拼的，所以拿掉中間的
   * 空白，改成直接相接。
   */
  logistics_number: string | null
  /**
   * 取貨門市名稱（結帳時選的門市,`ecpay_logistics_order.receiver_store_name`),
   * 跟 logistics_number 同一批新增——客人查詢時常常會想確認「我是不是選對
   * 門市了」，跟寄貨編號一起顯示在同一個資訊區塊。沒有物流單就是 null。
   */
  pickup_store_name: string | null
  /**
   * 給前端畫進度條用的結構化資料（參考 Apple 官網訂單查詢頁的四階段
   * 進度條設計，2026-09-11 使用者指定）。超商取貨跟宅配的階段名稱不同
   * （超商取貨到「備妥待取」就結束候補，最後一步是「已取貨」；宅配是
   * 「已出貨」到「已送達」），所以 `stage_labels` 依訂單實際的出貨方式
   * 動態決定，前端不需要自己判斷要顯示哪一組名稱。
   */
  progress: OrderStatusProgress
}

export type OrderStatusProgress = {
  /** 固定 4 個階段的中文標籤，依訂單是超商取貨還是宅配而不同 */
  stage_labels: string[]
  /**
   * 目前進度對應 stage_labels 的索引（0-based）。`-1` 代表不是正常的
   * 線性進度（訂單取消／逾期退回），這時候前端不該畫進度條，改顯示
   * `failed_label`。
   */
  active_index: number
  is_failed: boolean
  failed_label: string | null
  /** 目前這個階段是什麼時候發生的，沒有明確時間點就是 null */
  updated_at: string | null
}

type LogisticsOrderCandidate = {
  semantic_stage: "arrived" | "picked_up" | "delivery_failed" | null
  last_status_at: string | null
  // 選填：既有的 deriveProgress() 單元測試(見 __tests__/lookup-order-status-
  // progress.unit.spec.ts)只建構了 semantic_stage／last_status_at 兩個
  // 欄位的 fixture，這兩個新欄位跟進度條邏輯本身無關（deriveProgress()
  // 不會讀這兩個值),選填才不會逼著改動一堆不相干的既有測試案例。
  cvs_payment_no?: string | null
  cvs_validation_no?: string | null
  receiver_store_name?: string | null
}

/**
 * 組出消費者/超商臨櫃實際核對用的完整物流編號——見上面
 * `OrderStatusResult.logistics_number` 的說明。只有 7-ELEVEN
 * （UNIMARTC2C）會有 `cvs_validation_no`，其他超商是 null，這時候就只
 * 回傳 `cvs_payment_no` 本身。
 *
 * 2026-09-22：直接相接、中間不加分隔符——實際呼叫 ECPay 官方查詢 API 時
 * 發現回應本身就有一個 `ShipmentNo` 欄位，正是 `CVSPaymentNo` 跟
 * `CVSValidationNo` 這樣接起來的結果，不是我們自己猜格式。
 */
export function formatLogisticsNumber(
  cvsPaymentNo: string | null | undefined,
  cvsValidationNo: string | null | undefined
): string | null {
  if (!cvsPaymentNo) {
    return null
  }

  return cvsValidationNo ? `${cvsPaymentNo}${cvsValidationNo}` : cvsPaymentNo
}

const CVS_STAGE_LABELS = ["下達訂單", "正在處理", "備妥待取", "已取貨"]
const HOME_STAGE_LABELS = ["下達訂單", "正在處理", "已出貨", "已送達"]

/**
 * 有沒有對應的 ecpay_logistics_order 決定用哪一組階段名稱：有，代表這筆
 * 訂單走超商取貨（見 modules/ecpay-logistics/models/logistics-order.ts
 * 開頭「目前 logistics_type 固定是 CVS」的說明，這個模組還沒實作宅配）；
 * 沒有，就是走 Medusa 原生 fulfillment 的宅配訂單。
 */
export function deriveProgress(
  order: OrderCandidate,
  logisticsOrder: LogisticsOrderCandidate | null
): OrderStatusProgress {
  const stageLabels = logisticsOrder ? CVS_STAGE_LABELS : HOME_STAGE_LABELS

  if (order.status === "canceled") {
    return {
      stage_labels: stageLabels,
      active_index: -1,
      is_failed: true,
      failed_label: "訂單已取消",
      updated_at: null,
    }
  }

  if (logisticsOrder) {
    if (logisticsOrder.semantic_stage === "delivery_failed") {
      return {
        stage_labels: stageLabels,
        active_index: -1,
        is_failed: true,
        failed_label: "逾期未取，已退回",
        updated_at: logisticsOrder.last_status_at,
      }
    }
    if (logisticsOrder.semantic_stage === "picked_up") {
      return {
        stage_labels: stageLabels,
        active_index: 3,
        is_failed: false,
        failed_label: null,
        updated_at: logisticsOrder.last_status_at,
      }
    }
    if (logisticsOrder.semantic_stage === "arrived") {
      return {
        stage_labels: stageLabels,
        active_index: 2,
        is_failed: false,
        failed_label: null,
        updated_at: logisticsOrder.last_status_at,
      }
    }
    return {
      stage_labels: stageLabels,
      active_index: 1,
      is_failed: false,
      failed_label: null,
      updated_at: null,
    }
  }

  const fulfillmentStatus = deriveFulfillmentStatus(order)
  const activeFulfillment = (order.fulfillments ?? []).find((f) => !f.canceled_at)

  if (fulfillmentStatus === "canceled") {
    return {
      stage_labels: stageLabels,
      active_index: -1,
      is_failed: true,
      failed_label: "出貨已取消",
      updated_at: null,
    }
  }
  if (fulfillmentStatus === "delivered") {
    return {
      stage_labels: stageLabels,
      active_index: 3,
      is_failed: false,
      failed_label: null,
      updated_at: activeFulfillment?.delivered_at ?? null,
    }
  }
  if (fulfillmentStatus === "shipped") {
    return {
      stage_labels: stageLabels,
      active_index: 2,
      is_failed: false,
      failed_label: null,
      updated_at: activeFulfillment?.shipped_at ?? null,
    }
  }

  return {
    stage_labels: stageLabels,
    active_index: 1,
    is_failed: false,
    failed_label: null,
    updated_at: null,
  }
}

type OrderCandidate = {
  id: string
  email: string | null
  status: string
  created_at: string
  currency_code: string
  total: number
  subtotal: number
  metadata: Record<string, unknown> | null
  items: Array<{
    product_title: string | null
    variant_title: string | null
    thumbnail: string | null
    quantity: number
    unit_price: number | null
  }>
  shipping_methods: Array<{ name: string | null }>
  // `payment_status`／`fulfillment_status` 不是訂單實體上真的存在的欄位
  // ——直接用 query.graph() 點名要過，欄位就是不存在（已用真實 staging
  // 環境測過，Medusa 自己 Store API 的預設欄位清單也沒有這兩個，見
  // node_modules/@medusajs/medusa/dist/api/store/orders/query-config.js）。
  // 後台介面看到的付款/出貨狀態，是從下面這兩個關聯自己算出來的。
  payment_collections: Array<{ status: string | null }>
  fulfillments: Array<{
    shipped_at: string | null
    delivered_at: string | null
    canceled_at: string | null
  }>
}

/**
 * Medusa 付款集合的 status 本身就是完整的狀態字，沿用即可，不用再包一層
 * 對照表（跟出貨狀態不同——出貨要靠時間戳記自己判斷，沒有現成的單一
 * 欄位）。沒有任何 payment_collection（理論上不會發生，購物車轉訂單一定
 * 會建立）就當「尚未付款」。
 */
function derivePaymentStatus(order: OrderCandidate): string {
  return order.payment_collections?.[0]?.status ?? "not_paid"
}

function deriveFulfillmentStatus(order: OrderCandidate): string {
  const fulfillments = order.fulfillments ?? []

  if (fulfillments.length === 0) {
    return "not_fulfilled"
  }

  const active = fulfillments.filter((f) => !f.canceled_at)
  if (active.length === 0) {
    return "canceled"
  }

  if (active.every((f) => f.delivered_at)) {
    return "delivered"
  }
  if (active.every((f) => f.shipped_at)) {
    return "shipped"
  }

  return "fulfilled"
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
