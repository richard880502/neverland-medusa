import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { sendPasswordResetEmailWorkflow } from "../workflows/send-password-reset-email"
import { sendAdminPasswordResetEmailWorkflow } from "../workflows/send-admin-password-reset-email"

/**
 * Medusa 內建的 `generateResetPasswordTokenWorkflow` 只會 emit 這個事件
 * （見 node_modules/@medusajs/core-flows/dist/auth/workflows/generate-reset-password-token.js）,
 * 完全不會自己寄信——這是官方文件明講的預期行為，要自己接一個 subscriber。
 *
 * payload 形狀（同一份原始碼確認過）：
 *   { entity_id, actor_type, token, metadata }
 * `entity_id` 對 emailpass provider 而言就是註冊時用的 email。
 *
 * `actor_type` 分兩種：`"customer"`（WordPress 前台會員）跟 `"user"`
 * （Medusa 後台管理員帳號）——兩者連結目標跟信件內容都不同，各自對應
 * send-password-reset-email.ts／send-admin-password-reset-email.ts 兩個
 * workflow，不能共用同一份。
 */
export default async function authPasswordResetHandler({
  event: { data },
  container,
}: SubscriberArgs<{
  entity_id: string
  actor_type: string
  token: string
  metadata?: Record<string, unknown>
}>) {
  if ("customer" === data.actor_type) {
    await sendPasswordResetEmailWorkflow(container).run({
      input: {
        email: data.entity_id,
        token: data.token,
      },
    })
    return
  }

  if ("user" === data.actor_type) {
    await sendAdminPasswordResetEmailWorkflow(container).run({
      input: {
        email: data.entity_id,
        token: data.token,
      },
    })
  }
}

export const config: SubscriberConfig = {
  event: "auth.password_reset",
}
