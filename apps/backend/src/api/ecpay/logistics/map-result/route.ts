/**
 * 電子地圖選店結果（ServerReplyURL）。
 *
 * ## 這個端點與 /ecpay/logistics/notify 絕對不可共用
 *
 * 收到的欄位、驗證方式、回應格式三者全都不同：
 *
 *   這裡：是**消費者的瀏覽器**被綠界 POST 過來的（不是伺服器對伺服器），
 *         所以回應必須是 HTML 把人導回結帳頁。回 `1|OK` 的話消費者會看到
 *         畫面上只有四個字。官方回傳參數表也沒有 CheckMacValue，無法驗簽，
 *         真偽靠 ExtraData 帶回的一次性短碼。
 *
 *   notify：是綠界伺服器送來的，必須驗 MD5 檢查碼，回應必須是純文字 `1|OK`。
 *
 * ## Cookie 與 session
 *
 * 這是從 logistics.ecpay.com.tw 發起的跨站 POST，SameSite=Lax 的 session
 * cookie 不會被送出，所以**不能**靠 session 認 cart —— 這正是短碼機制存在的
 * 第二個理由（第一個是 ExtraData 只有 20 字元）。
 *
 * ## body 解析
 *
 * 綠界送的是 application/x-www-form-urlencoded，Medusa 預設只解析 JSON，
 * 沒有在 src/api/middlewares.ts 掛 urlencoded() 的話 req.body 會是空物件。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { safeStorefrontReturnUrl } from "../../../../lib/storefront-return-url"
import { resolveMapReturnUrl } from "../../../../modules/ecpay-logistics/lib/nonce"
import { loadLogisticsConfig } from "../../../../modules/ecpay-logistics/lib/config"
import { escapeHtml } from "../../../../modules/ecpay-logistics/lib/ecpay-logistics-api"
import type { StoreSelection } from "../../../../modules/ecpay-logistics/lib/callbacks"
import { recordEcpayStoreSelectionWorkflow } from "../../../../workflows/ecpay-logistics/record-store-selection"

/**
 * 產生導回結帳頁的 HTML。
 *
 * 三重保險：postMessage（若是被開在子視窗）、location 導轉、以及一個手動連結
 * （行動裝置若不允許 Cookie 或 script 被擋時仍能操作）。
 */
function buildResultHtml(
  message: string,
  returnUrl: string | undefined,
  selection?: StoreSelection
): string {
  const safeReturn = returnUrl ? escapeHtml(returnUrl) : ""
  const payload = JSON.stringify({
    type: "ecpay-cvs-selected",
    selection: selection ?? null,
  })
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")

  const storeLine = selection
    ? `<p>已選擇門市：${escapeHtml(selection.store_name || selection.store_id)}` +
      `（${escapeHtml(selection.store_id)}）</p>` +
      `<p>${escapeHtml(selection.address)}</p>`
    : ""

  const redirect = returnUrl
    ? `<p><a href="${safeReturn}">若沒有自動返回，請點這裡回到結帳頁</a></p>
  <script>
    try { if (window.opener) { window.opener.postMessage(${payload}, "*") } } catch (e) {}
    window.setTimeout(function () { window.location.replace("${safeReturn}") }, 1200)
  </script>`
    : `<script>
    try { if (window.opener) { window.opener.postMessage(${payload}, "*") } } catch (e) {}
  </script>`

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>超商門市選擇結果</title>
</head>
<body>
  <p>${escapeHtml(message)}</p>
  ${storeLine}
  ${redirect}
</body>
</html>`
}

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const payload = (req.body ?? {}) as Record<string, unknown>

  const { config } = await loadLogisticsConfig(req.scope)

  if (!Object.keys(payload).length) {
    // 幾乎一定是 middlewares.ts 沒掛 urlencoded()，這個錯很難從症狀猜到原因，
    // 所以訊息直接寫出可能的成因。
    logger.error(
      "[ecpay-logistics] 選店結果的 body 是空的。若綠界確實有送出資料，" +
        "請檢查 src/api/middlewares.ts 是否對 /ecpay/logistics/* 掛上 urlencoded()。"
    )
  }

  try {
    const { result } = await recordEcpayStoreSelectionWorkflow(req.scope).run({
      input: { payload },
    })

    if (!result.ok) {
      logger.warn(
        `[ecpay-logistics] 選店結果未採用：${result.reason ?? "未知原因"}｜` +
          `ExtraData=${String(payload.ExtraData ?? "-")}`
      )

      res
        .status(200)
        .set("Content-Type", "text/html; charset=utf-8")
        .send(
          buildResultHtml(
            `門市資訊未能寫入：${result.reason ?? "未知原因"}`,
            resolveMapReturnUrl(
              result.returnUrl,
              config.checkoutReturnUrl,
              safeStorefrontReturnUrl
            )
          )
        )
      return
    }

    if (result.reason) {
      logger.warn(`[ecpay-logistics] 選店結果有異常但已採用：${result.reason}`)
    }

    logger.info(
      `[ecpay-logistics] 已寫入門市：cart=${result.cartId}｜` +
        `${result.selection?.logistics_sub_type}｜${result.selection?.store_id}` +
        `｜${result.selection?.store_name ?? ""}`
    )

    res
      .set("Content-Type", "text/html; charset=utf-8")
      .send(
        buildResultHtml(
          "門市選擇完成，正在返回結帳頁。",
          resolveMapReturnUrl(
            result.returnUrl,
            config.checkoutReturnUrl,
            safeStorefrontReturnUrl
          ),
          result.selection
        )
      )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.error(`[ecpay-logistics] 處理選店結果失敗：${message}`)

    res
      .status(200)
      .set("Content-Type", "text/html; charset=utf-8")
      .send(
        buildResultHtml(
          "門市資訊處理失敗，請回到結帳頁重新選擇門市。",
          // 例外時拿不到短碼紀錄，只能用後台預設值
          config.checkoutReturnUrl
        )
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
    .send("ECPay logistics map-result endpoint is reachable. ECPay will POST here.")
}
