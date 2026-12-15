/**
 * 後台「這張物流單的代收貨款，綠界到底撥款了沒有？」的即時查詢。
 *
 * GET /admin/ecpay-logistics/orders/collection?order_id=order_xxx
 *
 * ## 為什麼要現打綠界，而不是讀 ecpay_logistics_status_log
 *
 * 「代收貨款已撥款給商店」（CollectionAllocateDate）這個日期只有在客人到門市取件之後
 * 才會出現，而那個時間點通常已經晚於我們最後一次記錄物流狀態的時間：
 *
 * 1. 取件之後綠界送來的新通知，如果狀態碼跟目前記錄的一樣（例如一直停在
 *    「已取件」），會被 record-status-notification 的判重邏輯視為重複通知
 *    直接丟棄，不會留下任何一筆 log。
 * 2. 補救用的重查排程（jobs/recheck-stale-logistics-orders.ts，每 6 小時跑一次）
 *    在物流單進入「已取件」之後就停止查詢，不會再去打這支 API。
 *
 * 兩件事加起來：撥款資料永遠不會被寫進 ecpay_logistics_status_log，所以
 * 想知道錢有沒有入帳，唯一的來源就是現問綠界。
 *
 * ## 這支 API 是唯讀的
 *
 * 不呼叫 recordEcpayLogisticsStatusWorkflow，也不寫入任何資料表——它只把
 * 綠界的回答翻譯成後台看得懂的欄位。回應只取 parseLogisticsCollection 挑
 * 出來的幾個欄位；綠界原始回應裡還有寄件人姓名、電話等個資，一律不外傳，
 * 也不寫進 log（失敗時只記錄錯誤訊息本身，不記錄原始回應）。
 *
 * 驗證由框架處理：Medusa 對整個 /admin 前綴掛了 authenticate，這裡不需要
 * 也不該自己加（見 src/api/admin/neverland-settings/route.ts 的說明）。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../../../../../modules/ecpay-logistics"
import { loadLogisticsConfig } from "../../../../../modules/ecpay-logistics/lib/config"
import { parseLogisticsCollection } from "../../../../../modules/ecpay-logistics/lib/collection"
import {
  buildQueryParams,
  requestQueryLogisticsTradeInfo,
} from "../../../../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type EcpayLogisticsModuleService from "../../../../../modules/ecpay-logistics/service"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const service =
    req.scope.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  const query = req.query as Record<string, unknown>
  const orderId = query.order_id

  if (typeof orderId !== "string" || !orderId) {
    res.status(400).json({ message: "缺少 order_id" })
    return
  }

  const orders = await service.listEcpayLogisticsOrders({ order_id: orderId })

  // 只有「有綠界物流單編號」且「沒有被取消」的物流單才查得到代收資料
  const usable = orders.filter(
    (order) => order.all_pay_logistics_id && !order.canceled_at
  )

  if (!usable.length) {
    const hasAny = orders.some((order) => order.all_pay_logistics_id)
    res.json({
      collection: null,
      message: hasAny ? "物流單已取消" : "沒有綠界物流單",
    })
    return
  }

  // 物流單可能取消後重建，只看最新建立的那張
  const latest = [...usable].sort((a, b) => {
    const aTime = a.created_at ? new Date(a.created_at).getTime() : 0
    const bTime = b.created_at ? new Date(b.created_at).getTime() : 0
    return bTime - aTime
  })[0]

  const { config, missing } = await loadLogisticsConfig(req.scope)

  if (missing.length) {
    res.json({ collection: null, message: "尚未設定綠界物流金鑰，無法查詢" })
    return
  }

  const params = buildQueryParams(config, {
    allPayLogisticsId: latest.all_pay_logistics_id ?? undefined,
  })

  let queried: Awaited<ReturnType<typeof requestQueryLogisticsTradeInfo>>
  try {
    queried = await requestQueryLogisticsTradeInfo(config.environment, params, {
      hashKey: config.hashKey,
      hashIv: config.hashIv,
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    logger.error(
      `[ecpay-logistics] 查詢代收貨款撥款失敗（${latest.all_pay_logistics_id}）：${detail}`
    )
    res.json({ collection: null, message: "向綠界查詢失敗，請稍後再試" })
    return
  }

  if (queried.checkMacValue !== "valid") {
    logger.error(
      `[ecpay-logistics] 查詢代收貨款撥款的回應驗簽失敗（${queried.checkMacValue}），` +
        "不採信這筆資料，避免把偽造/損毀的回應當成撥款依據。"
    )
    res.json({
      collection: null,
      message: "綠界回應的檢查碼驗證失敗，這次的結果不採用",
    })
    return
  }

  const collection = parseLogisticsCollection(queried.fields)

  if (!collection) {
    res.json({ collection: null, message: "綠界沒有回傳代收資料" })
    return
  }

  res.json({ collection, message: null })
}
