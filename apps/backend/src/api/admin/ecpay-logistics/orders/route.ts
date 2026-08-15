/**
 * 後台的物流單 API。
 *
 * GET  -> 列出物流單（可用 merchant_trade_no / all_pay_logistics_id / order_id 過濾）
 * POST -> 對綠界建立一張 C2C 物流訂單
 *
 * 驗證由框架處理：Medusa 對整個 /admin 前綴掛了 authenticate，這裡不需要
 * 也不該自己加（見 src/api/admin/neverland-settings/route.ts 的說明）。
 *
 * 寫入一律走 workflow，不直接呼叫服務 —— 這是專案 eslint 規則
 * （@medusajs/no-service-mutations-in-api-route）強制的。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../../../../modules/ecpay-logistics"
import type { C2cSubType } from "../../../../modules/ecpay-logistics/lib/constants"
import { C2C_SUB_TYPES } from "../../../../modules/ecpay-logistics/lib/constants"
import type EcpayLogisticsModuleService from "../../../../modules/ecpay-logistics/service"
import { createEcpayLogisticsOrderWorkflow } from "../../../../workflows/ecpay-logistics/create-logistics-order"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const service =
    req.scope.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  const query = req.query as Record<string, unknown>
  const filters: Record<string, string> = {}

  for (const key of ["merchant_trade_no", "all_pay_logistics_id", "order_id"]) {
    const value = query[key]
    if (typeof value === "string" && value) {
      filters[key] = value
    }
  }

  const orders = await service.listEcpayLogisticsOrders(filters)

  res.json({ orders })
}

interface CreateBody {
  cart_id?: string
  order_id?: string
  logistics_sub_type?: string
  goods_amount?: number | string
  goods_name?: string
  receiver_name?: string
  receiver_cellphone?: string
  receiver_phone?: string
  receiver_email?: string
  receiver_store_id?: string
  receiver_store_name?: string
  is_collection?: boolean
  collection_amount?: number | string
  trade_desc?: string
  remark?: string
  return_store_id?: string
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const body = (req.body ?? {}) as CreateBody

  const subType = body.logistics_sub_type ?? ""
  if (!C2C_SUB_TYPES.includes(subType as C2cSubType)) {
    res.status(400).json({
      message: `logistics_sub_type 必須是 C2C 子類型之一：${C2C_SUB_TYPES.join(", ")}`,
    })
    return
  }

  const goodsAmount = Number(body.goods_amount)
  if (!Number.isFinite(goodsAmount)) {
    res.status(400).json({ message: "goods_amount 必須是數字" })
    return
  }

  const required: Array<[string, string | undefined]> = [
    ["receiver_name", body.receiver_name],
    ["receiver_cellphone", body.receiver_cellphone],
    ["receiver_store_id", body.receiver_store_id],
  ]

  for (const [key, value] of required) {
    if (!value) {
      res.status(400).json({ message: `缺少必填欄位：${key}` })
      return
    }
  }

  try {
    const { result } = await createEcpayLogisticsOrderWorkflow(req.scope).run({
      input: {
        cartId: body.cart_id,
        orderId: body.order_id,
        logisticsSubType: subType as C2cSubType,
        goodsAmount: Math.round(goodsAmount),
        goodsName: body.goods_name,
        receiverName: body.receiver_name as string,
        receiverCellPhone: body.receiver_cellphone as string,
        receiverPhone: body.receiver_phone,
        receiverEmail: body.receiver_email,
        receiverStoreId: body.receiver_store_id as string,
        receiverStoreName: body.receiver_store_name,
        isCollection: body.is_collection,
        collectionAmount:
          body.collection_amount === undefined
            ? undefined
            : Math.round(Number(body.collection_amount)),
        tradeDesc: body.trade_desc,
        remark: body.remark,
        returnStoreId: body.return_store_id,
      },
    })

    res.json({ logistics_order: result })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error(`[ecpay-logistics] 後台建單失敗：${message}`)
    res.status(400).json({ message })
  }
}
