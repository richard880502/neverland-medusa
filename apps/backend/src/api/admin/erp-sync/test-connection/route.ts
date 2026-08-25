/**
 * 給後台「Neverland 設定」頁 ERP 整合區塊的「測試連線」按鈕用——只驗證
 * 目前生效的 ERP_API_BASE_URL／ERP_API_KEY（後台設定或環境變數）是否能
 * 打通、金鑰是否有效，不做任何資料庫寫入。
 *
 * 驗證由框架處理：Medusa 對整個 /admin 前綴掛了 authenticate，這裡不需要
 * 也不該自己加。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { pingErp } from "../../../../modules/neverland-erp-sync/lib/erp-client"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const result = await pingErp(req.scope)

  if (!result.ok) {
    res.status(200).json({ ok: false, reason: result.reason })
    return
  }

  res.json({ ok: true })
}
