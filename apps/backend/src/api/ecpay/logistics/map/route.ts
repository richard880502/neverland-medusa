/**
 * 電子地圖選店的進入點。
 *
 * GET  -> 回傳一頁自動送出的 POST 表單，把消費者的瀏覽器整頁導到綠界電子地圖。
 *         結帳頁的「選擇門市」按鈕直接連到這裡即可。
 * POST -> 回傳 JSON（endpoint + params），給想自己組表單的前端使用。
 *
 * 官方限制（8795.md），呼叫端務必遵守：
 *   - **不可**用 iframe 內嵌，否則消費者無法順利選店
 *   - iOS **不可**另開新視窗，必須同分頁導轉
 *   - 綠界電子地圖只吃 POST，不能用 GET 帶參數過去
 *
 * 可選參數 return_url：選店完成後導回的前台網址（須在 STOREFRONT_RETURN_ORIGINS /
 * STORE_CORS 白名單內），存在短碼紀錄裡，由 map-result 讀回；沒帶或不合格就用
 * 後台設定的 checkoutReturnUrl。
 *
 * 這個端點會發出一組一次性短碼並存進資料庫（ExtraData 只有 20 字元，塞不下
 * cart id）。短碼 30 分鐘有效、單次使用。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  buildAutoSubmitFormHtml,
  escapeHtml,
} from "../../../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import { safeStorefrontReturnUrl } from "../../../../lib/storefront-return-url"
import { startEcpayMapSelectionWorkflow } from "../../../../workflows/ecpay-logistics/start-map-selection"

/** 綠界的 Device 參數：0 = PC、1 = Mobile */
function detectDevice(userAgent: string | undefined): 0 | 1 {
  return /Mobile|Android|iPhone|iPad|iPod/i.test(userAgent ?? "") ? 1 : 0
}

function readParams(req: MedusaRequest): {
  cartId: string
  subType: string
  returnUrl: string | undefined
} {
  const query = req.query as Record<string, unknown>
  const body = (req.body ?? {}) as Record<string, unknown>

  const pick = (key: string, altKey: string): string => {
    const value = query[key] ?? query[altKey] ?? body[key] ?? body[altKey]
    return typeof value === "string" ? value.trim() : ""
  }

  return {
    cartId: pick("cart_id", "cartId"),
    subType: pick("sub_type", "logistics_sub_type"),
    // 只收白名單內的前台網址；不合格就當沒帶，map-result 會退回後台預設值
    returnUrl: safeStorefrontReturnUrl(pick("return_url", "returnUrl")),
  }
}

async function start(
  req: MedusaRequest,
  res: MedusaResponse,
  format: "html" | "json"
): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const { cartId, subType, returnUrl } = readParams(req)

  if (!cartId || !subType) {
    const message = "缺少參數：需要 cart_id 與 sub_type（例如 UNIMARTC2C、FAMIC2C）"
    if (format === "json") {
      res.status(400).json({ message })
    } else {
      res
        .status(400)
        .set("Content-Type", "text/html; charset=utf-8")
        .send(`<!DOCTYPE html><meta charset="utf-8"><p>${escapeHtml(message)}</p>`)
    }
    return
  }

  try {
    const { result } = await startEcpayMapSelectionWorkflow(req.scope).run({
      input: {
        cartId,
        logisticsSubType: subType,
        device: detectDevice(req.headers["user-agent"]),
        returnUrl,
      },
    })

    if (format === "json") {
      res.json({
        endpoint: result.endpoint,
        params: result.params,
        nonce: result.nonce,
        merchant_trade_no: result.merchantTradeNo,
        expires_at: result.expiresAt,
      })
      return
    }

    res
      .set("Content-Type", "text/html; charset=utf-8")
      .send(buildAutoSubmitFormHtml(result.endpoint, result.params))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error(`[ecpay-logistics] 產生電子地圖導轉失敗：${message}`)

    if (format === "json") {
      res.status(400).json({ message })
    } else {
      res
        .status(400)
        .set("Content-Type", "text/html; charset=utf-8")
        .send(
          `<!DOCTYPE html><meta charset="utf-8"><p>無法前往超商門市地圖：${escapeHtml(message)}</p>`
        )
    }
  }
}

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  await start(req, res, "html")
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  await start(req, res, "json")
}
