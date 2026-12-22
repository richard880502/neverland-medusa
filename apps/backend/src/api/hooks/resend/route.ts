/**
 * Resend 的 webhook：信件送達、退信等結果會送到這裡。
 *
 * 誰都能打這個網址，所以一定要先驗簽章。回 2xx 以外的狀態碼，Resend 會在
 * 5 秒、5 分鐘、30 分鐘…後重送。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { verifySvixSignature } from "../../../lib/verify-svix-signature"
import { parseResendEvent } from "../../../modules/email-delivery-report/lib/resend-event"
import { recordEmailDeliveryWorkflow } from "../../../workflows/record-email-delivery"

/**
 * 信剛寄出時，Resend 的通知可能比我們存好信件編號還早到，請它晚點再送一次。
 * 超過這個時間還找不到，就是同一個 Resend 帳號底下別的系統寄的信。
 */
const JUST_SENT_MS = 60_000

export const POST = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const secret = process.env.RESEND_WEBHOOK_SECRET

  if (!secret) {
    logger.warn(
      "[resend-webhook] 沒有設定 RESEND_WEBHOOK_SECRET，無法接收送達結果"
    )
    res.status(503).json({ message: "Webhook is not configured" })
    return
  }

  const verified = await verifySvixSignature({
    secret,
    rawBody: req.rawBody,
    headers: {
      id: req.header("svix-id"),
      timestamp: req.header("svix-timestamp"),
      signature: req.header("svix-signature"),
    },
  })
  if (!verified) {
    res.status(401).json({ message: "Invalid signature" })
    return
  }

  const report = parseResendEvent(req.body)
  if (!report) {
    // 沒在用的事件也要回 200，不然 Resend 會一直重送
    res.status(200).json({ ignored: true })
    return
  }

  const { result } = await recordEmailDeliveryWorkflow(req.scope).run({
    input: report,
  })
  if (
    result === "unknown-email" &&
    Date.now() - new Date(report.reported_at).getTime() < JUST_SENT_MS
  ) {
    res.status(503).json({ message: "Email is not recorded yet" })
    return
  }

  res.status(200).json({ received: true })
}
