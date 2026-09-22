/**
 * 讓後台「綠界物流資訊」widget 有一個「重新查詢狀態」按鈕可以打——見
 * workflows/ecpay-logistics/query-logistics-status.ts 開頭的完整說明
 * （之前完全依賴綠界被動送來的通知，一旦漏收就會永遠卡在舊狀態）。
 *
 * 驗證由框架處理：Medusa 對整個 /admin 前綴掛了 authenticate，這裡不需要
 * 也不該自己加（見 src/api/admin/neverland-settings/route.ts 的說明）。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { queryLogisticsStatusWorkflow } from "../../../../../workflows/ecpay-logistics/query-logistics-status"

interface QueryBody {
  merchant_trade_no?: string
  all_pay_logistics_id?: string
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as QueryBody

  const { result } = await queryLogisticsStatusWorkflow(req.scope).run({
    input: {
      merchantTradeNo: body.merchant_trade_no,
      allPayLogisticsId: body.all_pay_logistics_id,
    },
  })

  res.json(result)
}
