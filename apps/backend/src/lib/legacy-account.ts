/**
 * 舊站（WooCommerce）會員搬到 Medusa 時，決定要怎麼建立「有帳號」的顧客
 * （純函式，方便單元測試；實際動作在 src/api/admin/legacy-members/route.ts）。
 *
 * 背景（PRODUCTION_MIGRATION_GUIDE 9.4）：Admin API 建立的 Customer 沒有登入
 * 身分（has_account=false），按「忘記密碼」Medusa 回 201 卻不寄信；走一般的
 * register + /store/customers 又會建出重複的 Customer。所以由後台路由一次做完：
 * 建 emailpass 身分（隨機密碼）→ 建 has_account=true 的 Customer → 用
 * setAuthAppMetadata 把身分掛上去。舊密碼不搬，會員用「忘記密碼」設定新密碼。
 *
 * 同 Email 的訪客（has_account=false）紀錄不動，跟一般新註冊一樣並存；
 * 訪客訂單之後由 Email 驗證流程歸戶。
 */

export type LegacyMemberState = {
  /** 同 Email、已經有帳號（has_account=true）的顧客 */
  registeredCustomerId?: string
  /** 同 Email 的 emailpass 登入身分；linkedCustomerId 為 null 代表還沒掛到顧客 */
  identity?: { id: string; linkedCustomerId: string | null }
}

export type LegacyMemberPlan =
  | { action: "conflict"; reason: string }
  | {
      action: "ok"
      /** 要新建 has_account=true 的顧客（false 代表沿用已註冊的顧客） */
      createCustomer: boolean
      /** 要新建 emailpass 身分 */
      createIdentity: boolean
      /** 要把身分掛到顧客（app_metadata.customer_id） */
      linkIdentity: boolean
    }

export function planLegacyMember(state: LegacyMemberState): LegacyMemberPlan {
  const linked = state.identity?.linkedCustomerId ?? null

  if (state.registeredCustomerId) {
    if (linked && linked !== state.registeredCustomerId) {
      return {
        action: "conflict",
        reason: `這個 Email 的會員（${state.registeredCustomerId}）與登入身分連到的顧客（${linked}）不一致，請人工處理`,
      }
    }
    return {
      action: "ok",
      createCustomer: false,
      createIdentity: !state.identity,
      linkIdentity: linked === null,
    }
  }

  if (linked) {
    return {
      action: "conflict",
      reason: `這個 Email 的登入身分已經連到顧客 ${linked}，但找不到該會員帳號，請人工處理`,
    }
  }

  return {
    action: "ok",
    createCustomer: true,
    createIdentity: !state.identity,
    linkIdentity: true,
  }
}
