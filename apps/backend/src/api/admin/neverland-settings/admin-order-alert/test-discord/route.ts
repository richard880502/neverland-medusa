/**
 * 給後台「Neverland 設定」頁新訂單管理員通知群組的「傳送 Discord 測試訊息」
 * 按鈕用——只把測試訊息送到已儲存的 Discord Webhook，不做任何資料庫寫入。
 *
 * /admin 已由框架完成驗證，這裡不需要也不能自己加。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { describeError } from "../../../../../lib/describe-error"
import { postDiscordWebhook } from "../../../../../lib/discord-webhook"
import {
  buildDiscordTestMessage,
  resolveDiscordWebhookUrl,
} from "../../../../../modules/neverland-admin-alert/lib/discord-order-alert"
import { NEVERLAND_SETTINGS } from "../../../../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../../../../modules/neverland-settings/service"

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const stored = await req.scope
    .resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    .getGroup("admin_order_alert")
  const url = resolveDiscordWebhookUrl(stored)

  if (!url) {
    res.status(200).json({
      ok: false,
      reason: "還沒有 Discord Webhook 網址，請先填好並按「儲存」。",
    })
    return
  }

  try {
    await postDiscordWebhook(url, buildDiscordTestMessage())
    res.json({ ok: true })
  } catch (error) {
    res.status(200).json({ ok: false, reason: describeError(error) })
  }
}
