/**
 * 物流狀態通知（建單時帶給綠界的 ServerReplyURL）。
 *
 * ## 與 /ecpay/logistics/map-result 是兩回事，不可共用
 *
 *   這裡：綠界**伺服器**送來的 form POST，必須驗 MD5 檢查碼，
 *         回應必須是純文字 `1|OK`。
 *   map-result：消費者瀏覽器送來的，沒有檢查碼可驗，回應是 HTML。
 *
 * ## 回應格式的嚴格程度
 *
 * 綠界只認 `1|OK` 這個字串本身：帶引號、小寫 ok、缺分隔符、前後空白或換行、
 * 任何 HTML 標籤都算失敗。失敗會進入排程重發（三次後延到隔天，從貨態更新日起
 * 維持三天）—— 注意這與金流 AIO 的重試規則不同。
 *
 * ## 為什麼驗簽失敗也回 1|OK
 *
 * 與金流回呼相同的取捨：回 `1|OK` 只是叫綠界別再重試，我們並不執行任何業務
 * 邏輯，只記錄錯誤。回非 1|OK 只會讓同一筆偽造請求被重送三天。
 *
 * ## body 解析
 *
 * form POST，Medusa 預設只解析 JSON。src/api/middlewares.ts 沒掛
 * urlencoded() 的話 req.body 會是空的，於是「找不到 CheckMacValue」導致
 * 每一筆通知都被判成驗簽失敗，而綠界那端顯示成功（因為我們確實回了 1|OK）。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { parseStatusNotification } from "../../../../modules/ecpay-logistics/lib/callbacks"
import { loadLogisticsConfig } from "../../../../modules/ecpay-logistics/lib/config"
import { ECPAY_LOGISTICS_ACK } from "../../../../modules/ecpay-logistics/lib/constants"
import { recordEcpayLogisticsStatusWorkflow } from "../../../../workflows/ecpay-logistics/record-status-notification"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const payload = (req.body ?? {}) as Record<string, unknown>

  const { config, missing } = await loadLogisticsConfig(req.scope)

  if (!Object.keys(payload).length) {
    logger.error(
      "[ecpay-logistics] 狀態通知的 body 是空的。若綠界確實有送出資料，" +
        "請檢查 src/api/middlewares.ts 是否對 /ecpay/logistics/* 掛上 urlencoded()。"
    )
  }

  if (missing.includes("hash_key") || missing.includes("hash_iv")) {
    logger.error(
      "[ecpay-logistics] 無法驗證狀態通知：後台設定與環境變數都沒有物流的 HashKey/HashIV" +
        "（注意物流的金鑰與金流不同，不可共用）"
    )
    res.set("Content-Type", "text/plain").send(ECPAY_LOGISTICS_ACK)
    return
  }

  const parsed = parseStatusNotification(
    payload,
    config.hashKey,
    config.hashIv,
    config.merchantId
  )

  // 先回應綠界再處理，避免我們這邊處理較慢導致綠界判定逾時而重送。
  // 綠界只看回應內容，不看我們後續處理的結果。
  res.set("Content-Type", "text/plain").send(ECPAY_LOGISTICS_ACK)

  if (!parsed.valid) {
    logger.error(
      `[ecpay-logistics] 狀態通知驗簽失敗，已忽略（可能是偽造請求）：${parsed.reason}｜` +
        `MerchantTradeNo=${parsed.merchantTradeNo}｜AllPayLogisticsID=${parsed.allPayLogisticsId}`
    )
    return
  }

  try {
    await recordEcpayLogisticsStatusWorkflow(req.scope).run({
      input: {
        merchantTradeNo: parsed.merchantTradeNo,
        allPayLogisticsId: parsed.allPayLogisticsId,
        rtnCode: parsed.rtnCode,
        rtnMsg: parsed.rtnMsg,
        updateStatusDate: parsed.updateStatusDate,
        cvsPaymentNo: parsed.cvsPaymentNo,
        cvsValidationNo: parsed.cvsValidationNo,
        payload: payload,
      },
    })
  } catch (error) {
    // 已經回過 1|OK，綠界不會再重送這一筆，所以這種失敗需要人工補救 ——
    // 刻意記成 error 並附上足以人工對帳的所有識別碼。
    logger.error(
      "[ecpay-logistics] 狀態通知已受理但寫入失敗，需人工檢查！" +
        `MerchantTradeNo=${parsed.merchantTradeNo}｜` +
        `AllPayLogisticsID=${parsed.allPayLogisticsId}｜RtnCode=${parsed.rtnCode}｜` +
        `RtnMsg=${parsed.rtnMsg}｜錯誤=${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/** 綠界只會用 POST；GET 給人工確認端點可達 */
export const GET = async (
  _req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  res
    .set("Content-Type", "text/plain; charset=utf-8")
    .send("ECPay logistics notify endpoint is reachable. ECPay will POST here.")
}
