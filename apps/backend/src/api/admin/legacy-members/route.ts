/**
 * 舊站（WooCommerce）會員搬遷：建立「有帳號」的 Medusa 顧客＋emailpass 登入身分，
 * 讓會員用「忘記密碼」設定新密碼後就能登入。判斷邏輯與背景見
 * src/lib/legacy-account.ts；呼叫端是
 * neverland-medusa-poc/scripts/migrate-members-from-wc.mjs。
 *
 * - 冪等：同 Email 已經有會員帳號就不再建立，只補登入身分連結與群組，
 *   姓名等欄位不覆寫（以會員在新站自己填的為準）。
 * - 不搬舊密碼：身分用隨機密碼建立（不回傳、沒人知道）。
 * - body.send_reset === true 時順便寄「重設密碼」信（預設不寄）。
 *
 * 驗證由框架處理（/admin 前綴統一套用管理員或 Secret API Key 驗證）。
 */

import crypto from "node:crypto"

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type {
  AuthenticationInput,
  IAuthModuleService,
  ICustomerModuleService,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createCustomersWorkflow,
  generateResetPasswordTokenWorkflow,
  setAuthAppMetadataWorkflow,
} from "@medusajs/core-flows"

import { planLegacyMember } from "../../../lib/legacy-account"
import { assignDefaultCustomerGroupWorkflow } from "../../../workflows/customers/assign-default-customer-group"

type LegacyMemberBody = {
  email?: string
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  metadata?: Record<string, unknown>
  send_reset?: boolean
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null

export const POST = async (
  req: MedusaRequest<LegacyMemberBody>,
  res: MedusaResponse
): Promise<void> => {
  const body = req.body ?? {}
  // emailpass 的 entity_id 就是 Email；統一小寫，顧客資料與登入身分用同一個值
  const email = text(body.email)?.toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "缺少有效的 email")
  }

  const customerModule = req.scope.resolve<ICustomerModuleService>(Modules.CUSTOMER)
  const authModule = req.scope.resolve<IAuthModuleService>(Modules.AUTH)

  const [registered] = await customerModule.listCustomers({ email, has_account: true })
  const [providerIdentity] = await authModule.listProviderIdentities({
    provider: "emailpass",
    entity_id: email,
  })
  const authIdentity = providerIdentity?.auth_identity_id
    ? await authModule.retrieveAuthIdentity(providerIdentity.auth_identity_id)
    : undefined
  const linkedCustomerId =
    (authIdentity?.app_metadata?.customer_id as string | undefined) ?? null

  const plan = planLegacyMember({
    registeredCustomerId: registered?.id,
    identity: authIdentity ? { id: authIdentity.id, linkedCustomerId } : undefined,
  })
  if (plan.action === "conflict") {
    throw new MedusaError(MedusaError.Types.CONFLICT, plan.reason)
  }

  let authIdentityId = authIdentity?.id
  let createdIdentityId: string | undefined
  let customerId = registered?.id
  let createdCustomerId: string | undefined

  try {
    if (plan.createIdentity) {
      const result = await authModule.register("emailpass", {
        body: { email, password: crypto.randomBytes(32).toString("base64url") },
      } as AuthenticationInput)
      if (!result.success || !result.authIdentity) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          `建立登入身分失敗：${result.error ?? "未知錯誤"}`
        )
      }
      authIdentityId = createdIdentityId = result.authIdentity.id
    }

    if (plan.createCustomer) {
      const { result } = await createCustomersWorkflow(req.scope).run({
        input: {
          customersData: [
            {
              email,
              first_name: text(body.first_name),
              last_name: text(body.last_name),
              phone: text(body.phone),
              has_account: true,
              metadata: body.metadata ?? null,
            },
          ],
        },
      })
      customerId = createdCustomerId = result[0].id
    }

    if (plan.linkIdentity) {
      await setAuthAppMetadataWorkflow(req.scope).run({
        input: { authIdentityId: authIdentityId!, actorType: "customer", value: customerId! },
      })
    }
  } catch (error) {
    // 這次新建的東西沒全部完成就撤掉，重跑時會重新建立
    if (createdCustomerId) {
      await customerModule.deleteCustomers([createdCustomerId]).catch(() => undefined)
    }
    if (createdIdentityId) {
      await authModule.deleteAuthIdentities([createdIdentityId]).catch(() => undefined)
    }
    throw error
  }

  // 「一般會員」群組（舊站 PMPro 的「一般會員」等級）；已在群組內就不動
  const { result: group } = await assignDefaultCustomerGroupWorkflow(req.scope).run({
    input: { customerId: customerId! },
  })

  let resetSent = false
  if (body.send_reset === true) {
    const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig
    await generateResetPasswordTokenWorkflow(req.scope).run({
      input: {
        entityId: email,
        actorType: "customer",
        provider: "emailpass",
        secret: http.jwtSecret!,
        jwtOptions: http.jwtOptions,
      },
    })
    resetSent = true
  }

  res.json({
    customer_id: customerId,
    auth_identity_id: authIdentityId,
    created_customer: Boolean(createdCustomerId),
    created_identity: Boolean(createdIdentityId),
    linked: plan.linkIdentity,
    group_assigned: group.assigned,
    reset_sent: resetSent,
  })
}
