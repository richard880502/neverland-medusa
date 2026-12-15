import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  cancelOrderWorkflow,
  createPromotionsWorkflow,
} from "@medusajs/medusa/core-flows"

import {
  completeCart,
  createAdmin,
  createCart,
  httpSuite,
  PROVIDERS,
  registerCustomer,
  seedStore,
  selectPayment,
  waitFor,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

const MEMBER_A_EMAIL = "member-a@example.com"
const MEMBER_B_EMAIL = "member-b@example.com"
const OLD_PASSWORD = "test-password-1"
const NEW_PASSWORD = "new-password-2"

type Member = { customerId: string; headers: Headers }

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let memberA: Member
  let memberB: Member

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    await createAdmin(api, getContainer())
    memberA = await registerCustomer(api, fixture, MEMBER_A_EMAIL, OLD_PASSWORD)
    memberB = await registerCustomer(api, fixture, MEMBER_B_EMAIL, OLD_PASSWORD)
  })

  const readOrder = async (orderId: string) => {
    const orderModuleService = getContainer().resolve(Modules.ORDER)
    return orderModuleService.retrieveOrder(orderId, {
      select: ["id", "status", "metadata"],
    })
  }

  // 錢包回應的欄位名稱不是這份測試要釘的合約，用寬容讀法只認「有幾張、代碼是什麼」
  const readWallet = async (headers: Headers): Promise<any[]> => {
    const response = await api.get("/store/coupon-wallet", { headers })
    const body = response.data

    if (Array.isArray(body)) {
      return body
    }

    return body.coupons ?? body.wallet ?? body.entries ?? body.data ?? []
  }

  const walletCodes = (wallet: any[]): string[] =>
    wallet.map((entry) =>
      String(
        entry.code ?? entry.promotion_code ?? entry.promotion?.code ?? ""
      ).toUpperCase()
    )

  const placeBankTransferOrder = async (
    member: Member,
    email: string
  ): Promise<{ orderId: string }> => {
    const cart = await createCart(api, fixture, {
      headers: member.headers,
      email,
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })

    await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer, {
      headers: member.headers,
    })

    const completed = await completeCart(api, fixture, cart.id, member.headers)
    if (completed.status >= 400) {
      throw new Error(
        `銀行轉帳下單失敗：${completed.status} ${JSON.stringify(completed.data)}`
      )
    }

    const orderId: string = completed.data.order.id

    // 訂單成立的訂閱者才會把 order_code 寫進 metadata，等它寫好再動作，
    // 否則會讀到訂閱者寫入前的舊 metadata。
    const order = await waitFor(
      () => readOrder(orderId),
      (value) => Boolean(value.metadata?.order_code)
    )
    expect(order.metadata?.order_code).toBeTruthy()

    return { orderId }
  }

  const login = async (email: string, password: string) =>
    api.post(
      "/auth/customer/emailpass",
      { email, password },
      { validateStatus: () => true }
    )

  describe("更改密碼", () => {
    it("未登入不能更改密碼，密碼維持原樣", async () => {
      const response = await api.post(
        "/store/customers/me/change-password",
        { current_password: OLD_PASSWORD, new_password: NEW_PASSWORD },
        { headers: fixture.storeHeaders, validateStatus: () => true }
      )

      expect(response.status).toBe(401)

      const after = await login(MEMBER_A_EMAIL, OLD_PASSWORD)
      expect(after.status).toBe(200)
    })

    it("目前密碼不正確時不改密碼，舊密碼仍可登入", async () => {
      const response = await api.post(
        "/store/customers/me/change-password",
        { current_password: "wrong-password", new_password: NEW_PASSWORD },
        { headers: memberA.headers, validateStatus: () => true }
      )

      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.status).toBeLessThan(500)
      expect(JSON.stringify(response.data)).toContain("目前密碼不正確")

      const after = await login(MEMBER_A_EMAIL, OLD_PASSWORD)
      expect(after.status).toBe(200)
    })

    it("新密碼少於 8 碼不成立，舊密碼仍可登入", async () => {
      const response = await api.post(
        "/store/customers/me/change-password",
        { current_password: OLD_PASSWORD, new_password: "short1" },
        { headers: memberA.headers, validateStatus: () => true }
      )

      expect(response.status).toBe(400)

      const after = await login(MEMBER_A_EMAIL, OLD_PASSWORD)
      expect(after.status).toBe(200)
    })

    it("密碼正確時更改成功，新密碼可登入、舊密碼失效", async () => {
      const changed = await api.post(
        "/store/customers/me/change-password",
        { current_password: OLD_PASSWORD, new_password: NEW_PASSWORD },
        { headers: memberA.headers }
      )

      expect(changed.status).toBe(200)

      const oldLogin = await login(MEMBER_A_EMAIL, OLD_PASSWORD)
      expect(oldLogin.status).toBe(401)

      const newLogin = await login(MEMBER_A_EMAIL, NEW_PASSWORD)
      expect(newLogin.status).toBe(200)
    })
  })

  describe("會員提出取消訂單", () => {
    it("未登入不能提出取消請求，訂單資料不變", async () => {
      const { orderId } = await placeBankTransferOrder(memberA, MEMBER_A_EMAIL)

      const response = await api.post(
        `/store/orders/${orderId}/request-cancellation`,
        { reason: "下錯品項" },
        { headers: fixture.storeHeaders, validateStatus: () => true }
      )

      expect(response.status).toBe(401)

      const after = await readOrder(orderId)
      expect(after.metadata?.cancellation_requested_at).toBeUndefined()
      expect(after.metadata?.cancellation_requested_reason).toBeUndefined()
      expect(after.status).toBe("pending")
    })

    it("會員 B 不能對會員 A 的訂單提出取消請求", async () => {
      const { orderId } = await placeBankTransferOrder(memberA, MEMBER_A_EMAIL)

      const response = await api.post(
        `/store/orders/${orderId}/request-cancellation`,
        { reason: "下錯品項" },
        { headers: memberB.headers, validateStatus: () => true }
      )

      expect(response.status).toBe(400)
      expect(JSON.stringify(response.data)).toContain("找不到這筆訂單")

      const after = await readOrder(orderId)
      expect(after.metadata?.cancellation_requested_at).toBeUndefined()
      expect(after.status).toBe("pending")
    })

    it("會員 A 提出取消請求後訂單仍是 pending，不會自己取消", async () => {
      const { orderId } = await placeBankTransferOrder(memberA, MEMBER_A_EMAIL)

      const response = await api.post(
        `/store/orders/${orderId}/request-cancellation`,
        { reason: "下錯品項" },
        { headers: memberA.headers }
      )

      expect(response.status).toBe(200)

      const after = await readOrder(orderId)
      expect(after.metadata?.cancellation_requested_at).toBeTruthy()
      expect(after.metadata?.cancellation_requested_reason).toBe("下錯品項")
      expect(after.status).toBe("pending")
    })

    it("已取消的訂單不能再提出取消請求", async () => {
      const { orderId } = await placeBankTransferOrder(memberA, MEMBER_A_EMAIL)

      await cancelOrderWorkflow(getContainer() as MedusaContainer).run({
        input: { order_id: orderId },
      })

      const response = await api.post(
        `/store/orders/${orderId}/request-cancellation`,
        { reason: "下錯品項" },
        { headers: memberA.headers, validateStatus: () => true }
      )

      expect(response.status).toBe(400)
      expect(JSON.stringify(response.data)).toContain("已經是取消狀態")

      const after = await readOrder(orderId)
      expect(after.status).toBe("canceled")
    })
  })

  describe("優惠券錢包", () => {
    const createPromotion = async (code: string, status: "active" | "inactive") => {
      const { result } = await createPromotionsWorkflow(
        getContainer() as MedusaContainer
      ).run({
        input: {
          promotionsData: [
            {
              code,
              type: "standard",
              status,
              application_method: {
                type: "percentage",
                target_type: "order",
                allocation: undefined,
                value: 10,
                currency_code: "twd",
              },
            },
          ],
        },
      })

      return result[0]
    }

    it("未登入不能看錢包也不能領券", async () => {
      await createPromotion("NOAUTH-COUPON", "active")

      const walletResponse = await api.get("/store/coupon-wallet", {
        headers: fixture.storeHeaders,
        validateStatus: () => true,
      })
      expect(walletResponse.status).toBe(401)

      const claimResponse = await api.post(
        "/store/coupon-wallet/claim",
        { code: "NOAUTH-COUPON" },
        { headers: fixture.storeHeaders, validateStatus: () => true }
      )
      expect(claimResponse.status).toBe(401)

      // 未登入的請求不能在任何人的錢包留下資料
      expect(await readWallet(memberA.headers)).toHaveLength(0)
    })

    it("可以領取有效優惠券，錢包看得到這張", async () => {
      await createPromotion("WALLET-ACTIVE", "active")

      const claimed = await api.post(
        "/store/coupon-wallet/claim",
        { code: "WALLET-ACTIVE" },
        { headers: memberA.headers }
      )

      expect(claimed.status).toBe(200)

      const wallet = await readWallet(memberA.headers)
      expect(wallet).toHaveLength(1)
      expect(walletCodes(wallet)).toContain("WALLET-ACTIVE")
    })

    it("同一張券不能重複領取，錢包只有一筆", async () => {
      await createPromotion("WALLET-ONCE", "active")

      const first = await api.post(
        "/store/coupon-wallet/claim",
        { code: "WALLET-ONCE" },
        { headers: memberA.headers }
      )
      expect(first.status).toBe(200)

      const second = await api.post(
        "/store/coupon-wallet/claim",
        { code: "WALLET-ONCE" },
        { headers: memberA.headers, validateStatus: () => true }
      )

      expect(second.status).toBeGreaterThanOrEqual(400)
      expect(second.status).toBeLessThan(500)
      expect(JSON.stringify(second.data)).toContain("已經領取過")

      const wallet = await readWallet(memberA.headers)
      expect(wallet).toHaveLength(1)
      expect(walletCodes(wallet)).toContain("WALLET-ONCE")
    })

    it("不存在的優惠券代碼領不到，錢包保持空白", async () => {
      const response = await api.post(
        "/store/coupon-wallet/claim",
        { code: "NO-SUCH-COUPON" },
        { headers: memberA.headers, validateStatus: () => true }
      )

      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.status).toBeLessThan(500)
      expect(await readWallet(memberA.headers)).toHaveLength(0)
    })

    it("下架的優惠券不能領取，錢包保持空白", async () => {
      await createPromotion("WALLET-INACTIVE", "inactive")

      const response = await api.post(
        "/store/coupon-wallet/claim",
        { code: "WALLET-INACTIVE" },
        { headers: memberA.headers, validateStatus: () => true }
      )

      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.status).toBeLessThan(500)
      expect(await readWallet(memberA.headers)).toHaveLength(0)
    })

    it("會員 A 領到的券不會出現在會員 B 的錢包", async () => {
      await createPromotion("WALLET-PRIVATE", "active")

      const claimed = await api.post(
        "/store/coupon-wallet/claim",
        { code: "WALLET-PRIVATE" },
        { headers: memberA.headers }
      )
      expect(claimed.status).toBe(200)

      const walletA = await readWallet(memberA.headers)
      expect(walletCodes(walletA)).toContain("WALLET-PRIVATE")

      const walletB = await readWallet(memberB.headers)
      expect(walletCodes(walletB)).not.toContain("WALLET-PRIVATE")
    })
  })
})
