/**
 * 確認 Email 驗證信裡的驗證碼——刻意不需要登入。
 *
 * 訪客點驗證信連結時通常沒有現成的登入 session（可能是換了一台裝置、
 * 換了瀏覽器），驗證碼本身就是持有即授權的憑證，跟這個專案其他「拿著
 * 信件裡的一次性碼/token 就能操作」的端點（訂單移轉 accept、忘記密碼
 * update）是同一種模式。
 *
 * 見 workflows/steps/confirm-customer-email-verification.ts 的完整說明：
 * 這裡除了確認驗證碼，還會把結果寫回顧客資料、並觸發訪客訂單自動歸戶
 * （非同步，不會卡在這支 API 的回應裡）。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { confirmCustomerEmailVerificationWorkflow } from "../../../../workflows/confirm-customer-email-verification"

export const POST = async (
  req: MedusaRequest<{ code?: string; code_provider?: string }>,
  res: MedusaResponse
): Promise<void> => {
  const code = req.body?.code

  if (typeof code !== "string" || !code) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "缺少驗證碼。")
  }

  const codeProvider =
    typeof req.body?.code_provider === "string" ? req.body.code_provider : undefined

  const { result } = await confirmCustomerEmailVerificationWorkflow(req.scope).run({
    input: { code, codeProvider },
  })

  res.json({ success: true, email: result.email })
}
