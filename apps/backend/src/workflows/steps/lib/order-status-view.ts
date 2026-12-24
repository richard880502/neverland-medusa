/**
 * 訂單狀態的唯一算法：把一筆訂單（加上它的超商物流單）轉成客人看得懂的
 * 狀態資料（進度條、付款狀態、取貨門市、物流編號）。
 *
 * 兩個入口共用這一份，不要各自再算一次：
 *   - 訪客查詢：workflows/steps/lookup-order-status.ts（訂單編號＋Email）
 *   - 會員頁面：workflows/steps/list-customer-order-statuses.ts（登入會員自己的訂單）
 *
 * 要增加或修改客人看到的訂單狀態，改這個檔案。說明見 docs/order-status.md。
 */

import type { MedusaContainer, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../../../modules/ecpay-logistics"
import { describeLogisticsSemanticStage } from "../../../modules/ecpay-logistics/lib/status-semantics"
import type { LogisticsSemanticStage } from "../../../modules/ecpay-logistics/lib/status-semantics"
import type EcpayLogisticsModuleService from "../../../modules/ecpay-logistics/service"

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
   * 超商取貨的語意物流狀態中文說明（例如「已到店，可取貨」），沒有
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

export type LogisticsOrderCandidate = {
  /** 這張物流單屬於哪一筆訂單；一次查多筆訂單時用它分組 */
  order_id?: string | null
  semantic_stage: LogisticsSemanticStage | null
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

const CVS_STAGE_LABELS = ["下達訂單", "正在處理", "已寄出", "備妥待取", "已取貨"]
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
        active_index: 4,
        is_failed: false,
        failed_label: null,
        updated_at: logisticsOrder.last_status_at,
      }
    }
    if (logisticsOrder.semantic_stage === "arrived") {
      return {
        stage_labels: stageLabels,
        active_index: 3,
        is_failed: false,
        failed_label: null,
        updated_at: logisticsOrder.last_status_at,
      }
    }
    if (logisticsOrder.semantic_stage === "shipped") {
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

export type OrderCandidate = {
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
export function derivePaymentStatus(order: OrderCandidate): string {
  return order.payment_collections?.[0]?.status ?? "not_paid"
}

export function deriveFulfillmentStatus(order: OrderCandidate): string {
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
 * 查訂單狀態要用的欄位。
 *
 * `shipping_methods.amount` 一定要跟 `total`／`subtotal` 一起查：只要選了
 * `shipping_methods` 卻沒帶 `amount`，Medusa 算出來的 total／subtotal 會少算
 * 一次運費，而且不會報錯（2026-09-11 用真實測試站訂單和官方
 * `/store/orders/:id` 都重現過）。
 *
 * `items.*` 要整包查：混著單獨列 OrderItem／OrderLineItem 各自的欄位，會拿到
 * 沒有正確合併的資料（見 get-order-by-merchant-trade-no.ts 的說明）。
 */
export const ORDER_STATUS_FIELDS = [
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
]

/**
 * 把一筆訂單和它的超商物流單（沒有就是 null）轉成客人看到的狀態資料。
 *
 * 「訂單總計」故意用 subtotal 而不是 total：付款被取消時 Medusa 的
 * order.total 會變成 0，subtotal（商品＋運費－折扣）才是這筆訂單原本的金額
 * （2026-09-11 用真實測試站訂單查證）。
 */
export function buildOrderStatusResult(
  order: OrderCandidate,
  logisticsOrder: LogisticsOrderCandidate | null
): OrderStatusResult {
  const orderCode = order.metadata?.order_code

  return {
    order_code: typeof orderCode === "string" ? orderCode : "",
    status: order.status,
    fulfillment_status: deriveFulfillmentStatus(order),
    payment_status: derivePaymentStatus(order),
    created_at: order.created_at,
    currency_code: order.currency_code,
    total: order.subtotal,
    shipping_method: order.shipping_methods?.[0]?.name ?? null,
    logistics_status: describeLogisticsSemanticStage(
      logisticsOrder?.semantic_stage ?? null
    ),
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
}

export type LoadedOrderStatus = {
  order: OrderCandidate
  result: OrderStatusResult
}

/**
 * 依條件查訂單，連同各自的超商物流單一次查好，回傳算好的狀態。
 * 誰可以看哪一筆訂單由呼叫端決定（用 filters 限制，或查完再比對），這裡不判斷。
 */
export async function loadOrderStatusResults(
  container: MedusaContainer,
  filters: Record<string, unknown>
): Promise<LoadedOrderStatus[]> {
  const query = container.resolve<RemoteQueryFunction>(
    ContainerRegistrationKeys.QUERY
  )
  const { data } = await query.graph({
    entity: "order",
    fields: ORDER_STATUS_FIELDS,
    filters,
  })
  const orders = data as unknown as OrderCandidate[]

  if (orders.length === 0) {
    return []
  }

  const logisticsService =
    container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
  const logisticsOrders = (await logisticsService.listEcpayLogisticsOrders({
    order_id: orders.map((order) => order.id),
  })) as unknown as LogisticsOrderCandidate[]

  // 一筆訂單取第一張物流單，跟原本單筆查詢的取法一樣
  const logisticsByOrderId = new Map<string, LogisticsOrderCandidate>()
  for (const logisticsOrder of logisticsOrders) {
    if (
      logisticsOrder.order_id &&
      !logisticsByOrderId.has(logisticsOrder.order_id)
    ) {
      logisticsByOrderId.set(logisticsOrder.order_id, logisticsOrder)
    }
  }

  return orders.map((order) => ({
    order,
    result: buildOrderStatusResult(
      order,
      logisticsByOrderId.get(order.id) ?? null
    ),
  }))
}