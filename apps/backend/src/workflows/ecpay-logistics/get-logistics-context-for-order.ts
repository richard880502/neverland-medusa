import type {
  IFulfillmentModuleService,
  IOrderModuleService,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import {
  CART_METADATA_KEY,
  type StoreSelection,
} from "../../modules/ecpay-logistics/lib/callbacks"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"

export type GetLogisticsContextForOrderInput = {
  orderId: string
}

export type LogisticsShippingAddress = {
  firstName: string | null
  lastName: string | null
  phone: string | null
}

export type GetLogisticsContextForOrderResult = {
  /** 這筆訂單已經建過物流單時的 id；有值代表其餘欄位都不會查，呼叫端應直接視為冪等略過 */
  alreadyCreatedId: string | null
  /** 訂單已取消，不該再建物流單 */
  orderCanceled: boolean
  /** 選店資料；null 代表這不是超商取貨訂單（例如郵局宅配），呼叫端應靜默略過 */
  storeSelection: StoreSelection | null
  /** 見 LogisticsOrderContext.shippingSubType（resolve-order-input.ts） */
  shippingSubType?: string | null
  email: string | null
  total: number | null
  shippingAddress: LogisticsShippingAddress | null
}

/**
 * 給「付款完成後自動建立物流單」用的訂單上下文查詢。
 *
 * ## 為什麼查訂單用 orderModule.retrieveOrder()，不是 query.graph()
 *
 * 這個專案已經在 query.graph() 對 entity: "order" 上踩過兩次地雷（見
 * workflows/ecpay/get-order-by-merchant-trade-no.ts 檔頭的完整說明：items
 * 欄位混查會壞、payment_status 是計算欄位查不到會回傳假的預設值）。這裡要
 * 查的 metadata 欄位在這個專案裡從來沒被 query.graph() 查過，沒有前例證明
 * 它會正確解析，索性直接用 Order 模組的 service 查——跟
 * record-store-selection.ts 查 cart 用 cartModule.retrieveCart() 是同一種
 * 「型別上一律正確、不受欄位怎麼列的影響」的作法，不重蹈覆轍。
 *
 * ## 為什麼先查有沒有建過物流單，才查訂單
 *
 * 綠界回呼是有可能重送的（見 api/ecpay/callback/route.ts 檔頭說明）。這裡先
 * 用 order_id 查一次 ecpay_logistics_order，有結果就直接回報「已存在」，
 * 呼叫端不需要再往下查訂單、也不會誤觸發第二次建單——這是最便宜的短路，
 * 不需要另外查訂單資料。
 *
 * ⚠️ 這個檢查不是原子操作：order_id 只有普通索引，不是唯一索引。理論上兩個
 * 幾乎同時抵達的回呼都可能通過「還沒建過」的檢查，各自建一次物流單（而且
 * 物流單沒有取消 API，見 create-logistics-order.ts 的說明）。回呼已經在最
 * 前面立刻回 1|OK，正常情況下綠界重送同一筆回呼的機率很低，這裡先不加
 * 資料庫層級的唯一索引，只記錄這個殘留風險。
 */
const getLogisticsContextForOrderStep = createStep(
  "get-logistics-context-for-order",
  async (
    input: GetLogisticsContextForOrderInput,
    { container }
  ): Promise<StepResponse<GetLogisticsContextForOrderResult>> => {
    const logisticsService =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

    const existing = await logisticsService.listEcpayLogisticsOrders({
      order_id: input.orderId,
    })

    if (existing.length) {
      return new StepResponse<GetLogisticsContextForOrderResult>({
        alreadyCreatedId: existing[0].id,
        orderCanceled: false,
        storeSelection: null,
        email: null,
        total: null,
        shippingAddress: null,
      })
    }

    const orderModule = container.resolve<IOrderModuleService>(Modules.ORDER)
    const order = await orderModule.retrieveOrder(input.orderId, {
      select: ["id", "email", "total", "metadata", "canceled_at"],
      relations: ["shipping_address", "shipping_methods"],
    })

    const shippingSubType = await resolveShippingSubType(
      container.resolve<IFulfillmentModuleService>(Modules.FULFILLMENT),
      (order.shipping_methods ?? []) as Array<{
        shipping_option_id?: string | null
      }>
    )

    const metadata = (order.metadata ?? {}) as Record<string, unknown>
    const storeSelection =
      (metadata[CART_METADATA_KEY] as StoreSelection | undefined) ?? null

    const address = order.shipping_address as
      | { first_name?: string | null; last_name?: string | null; phone?: string | null }
      | null
      | undefined

    return new StepResponse<GetLogisticsContextForOrderResult>({
      alreadyCreatedId: null,
      orderCanceled: Boolean(order.canceled_at),
      storeSelection,
      shippingSubType,
      email: order.email ?? null,
      // TWD 沒有小數位，order.total 本來就是整數金額，不需要像部分貨幣那樣做
      // 分／元轉換——這裡沿用專案裡其他地方對 order.total 的既有假設。
      total: typeof order.total === "number" ? order.total : Number(order.total),
      shippingAddress: address
        ? {
            firstName: address.first_name ?? null,
            lastName: address.last_name ?? null,
            phone: address.phone ?? null,
          }
        : null,
    })
  }
)

/**
 * 訂單運送方式對應的超商子類型（出貨選項 metadata.ecpay_logistics_sub_type）。
 * 有運送方式但都不是超商 -> null；查不到運送方式／出貨選項 -> undefined。
 */
async function resolveShippingSubType(
  fulfillmentModule: IFulfillmentModuleService,
  methods: Array<{ shipping_option_id?: string | null }>
): Promise<string | null | undefined> {
  const optionIds = methods
    .map((method) => method.shipping_option_id)
    .filter((id): id is string => !!id)

  if (!optionIds.length) {
    return undefined
  }

  const options = await fulfillmentModule.listShippingOptions(
    { id: optionIds },
    { select: ["id", "metadata"], withDeleted: true }
  )

  if (!options.length) {
    return undefined
  }

  const subType = options
    .map((option) => option.metadata?.ecpay_logistics_sub_type)
    .find((value): value is string => typeof value === "string" && value !== "")

  return subType ?? null
}

export const getEcpayLogisticsContextForOrderWorkflow = createWorkflow(
  "get-ecpay-logistics-context-for-order",
  (input: GetLogisticsContextForOrderInput) => {
    const result = getLogisticsContextForOrderStep(input)
    return new WorkflowResponse(result)
  }
)
