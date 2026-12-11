/**
 * 後台「綠界物流資訊」widget 的「取消物流單」按鈕打這支——見
 * workflows/ecpay-logistics/cancel-logistics-order.ts 開頭的完整說明。
 *
 * 驗證由框架處理：Medusa 對整個 /admin 前綴掛了 authenticate，這裡不需要
 * 也不該自己加（見 src/api/admin/neverland-settings/route.ts 的說明）。
 */

import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { cancelEcpayLogisticsOrderWorkflow } from "../../../../../workflows/ecpay-logistics/cancel-logistics-order"

interface CancelBody {
  merchant_trade_no?: string
}

export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as CancelBody

  if (!body.merchant_trade_no) {
    res.status(400).json({ success: false, message: "缺少 merchant_trade_no" })
    return
  }

  const { result } = await cancelEcpayLogisticsOrderWorkflow(req.scope).run({
    input: {
      merchantTradeNo: body.merchant_trade_no,
      triggeredBy: `admin:${req.auth_context?.actor_id ?? "unknown"}`,
    },
  })

  res.json(result)
}
