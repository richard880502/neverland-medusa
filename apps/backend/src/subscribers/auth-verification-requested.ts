import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { sendVerificationEmailWorkflow } from "../workflows/send-verification-email"

/**
 * Medusa 內建的 `requestVerificationWorkflow` 只會 emit 這個事件（見
 * node_modules/@medusajs/core-flows/dist/auth/workflows/request-verification.js),
 * 完全不會自己寄信——這是官方文件明講的預期行為，要自己接一個 subscriber。
 *
 * payload 形狀（同一份原始碼確認過）：
 *   { entity_id, entity_type, code_provider, auth_identity_id, code, expires_at, metadata }
 * `entity_id` 是 WordPress 端呼叫 `/auth/verification/request` 時傳入的值——
 * 這個專案的慣例是傳 email（跟密碼重設用同一個 identity 慣例），見
 * class-medusa-client.php 的 request_email_verification()。
 */
export default async function authVerificationRequestedHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  entity_id: string
  entity_type: string
  code_provider: string
  code: string
}>) {
  if ("customer" !== data.entity_type) {
    return
  }

  await sendVerificationEmailWorkflow(container).run({
    input: {
      email: data.entity_id,
      code: data.code,
    },
  })
}

export const config: SubscriberConfig = {
  event: "auth.verification_requested",
}
