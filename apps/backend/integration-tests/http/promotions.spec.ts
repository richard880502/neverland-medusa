import { createPromotionsWorkflow } from "@medusajs/medusa/core-flows"

import { listOrders } from "../helpers/place-order"
import {
  completeCart,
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

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let member: { customerId: string; headers: Headers }

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    member = await registerCustomer(api, fixture, "member@example.com")

    const promotion = (
      code: string,
      type: "percentage" | "fixed",
      value: number,
      targetType: "items" | "shipping_methods" = "items"
    ) => ({
      code,
      type: "standard" as const,
      status: "active" as const,
      application_method: {
        type,
        value,
        target_type: targetType,
        allocation: "across" as const,
        currency_code: "twd",
      },
    })

    await createPromotionsWorkflow(getContainer()).run({
      input: {
        promotionsData: [
          promotion("TEN", "percentage", 10),
          promotion("MINUS50", "fixed", 50),
          promotion("FREESHIP", "percentage", 100, "shipping_methods"),
        ],
      },
    })
  })

  // 商品 500 ＋ 本島運費 100
  const newCart = (options: Parameters<typeof createCart>[2] = {}) =>
    createCart(api, fixture, {
      shippingOptionId: fixture.shippingOptionIds.mainland,
      ...options,
    })

  const applyCode = (cartId: string, code: string, headers?: Headers) =>
    api.post(
      `/store/carts/${cartId}/promotions`,
      { promo_codes: [code] },
      { headers: headers ?? fixture.storeHeaders }
    )

  const totalOf = async (cartId: string): Promise<number> => {
    const { data } = await api.get(`/store/carts/${cartId}`, {
      headers: fixture.storeHeaders,
    })

    return data.cart.total
  }

  it.each([
    ["TEN", 1, 550],
    ["MINUS50", 1, 550],
    ["MINUS50", 2, 1050],
    ["FREESHIP", 1, 500],
  ])("%s 買 %i 件，總額是 %i", async (code, quantity, total) => {
    const cart = await newCart({ quantity })
    await applyCode(cart.id, code)
    expect(await totalOf(cart.id)).toBe(total)
  })

  it("同一個折扣碼輸入兩次只折一次", async () => {
    const cart = await newCart()
    await applyCode(cart.id, "TEN")
    await applyCode(cart.id, "TEN")
    expect(await totalOf(cart.id)).toBe(550)
  })

  it("改數量會重算折扣，不會疊加", async () => {
    const cart = await newCart()
    await applyCode(cart.id, "TEN")
    await api.post(
      `/store/carts/${cart.id}/line-items/${cart.items[0].id}`,
      { quantity: 2 },
      { headers: fixture.storeHeaders }
    )
    expect(await totalOf(cart.id)).toBe(1000)
  })

  it("移除折扣碼會恢復原價", async () => {
    const cart = await newCart()
    await applyCode(cart.id, "TEN")
    await api.delete(`/store/carts/${cart.id}/promotions`, {
      headers: fixture.storeHeaders,
      data: { promo_codes: ["TEN"] },
    })
    expect(await totalOf(cart.id)).toBe(600)
  })

  it("不存在的折扣碼不會改變總額", async () => {
    const cart = await newCart()
    await applyCode(cart.id, "NO-SUCH-CODE").catch(() => undefined)
    expect(await totalOf(cart.id)).toBe(600)
  })

  it("訂單和應收金額都是折扣後的金額", async () => {
    const cart = await newCart()
    await applyCode(cart.id, "TEN")
    await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer)
    const { data } = await completeCart(api, fixture, cart.id)
    expect(data.order.total).toBe(550)

    const [order] = await listOrders(getContainer())
    expect(Number(order.payment_collections[0].amount)).toBe(550)
  })

  it("會員用掉領取的優惠券後，錢包標成已使用", async () => {
    const { headers } = member
    await api.post("/store/coupon-wallet/claim", { code: "TEN" }, { headers })

    const cart = await newCart({ headers, email: "member@example.com" })
    await applyCode(cart.id, "TEN", headers)
    await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer, {
      headers,
    })
    const { data } = await completeCart(api, fixture, cart.id, headers)
    expect(data.type).toBe("order")

    const wallet = await waitFor(
      async () =>
        (await api.get("/store/coupon-wallet", { headers })).data.wallet,
      ({ used }) => used.length > 0
    )
    expect(wallet.used.map((entry: { code: string }) => entry.code)).toEqual([
      "TEN",
    ])
    expect(wallet.available).toHaveLength(0)
  })
})
