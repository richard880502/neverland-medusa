import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  completeCart,
  createAdmin,
  createCart,
  httpSuite,
  PROVIDERS,
  registerCustomer,
  seedStore,
  selectPayment,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { userId: string; headers: Headers }

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
  })

  /** 把購物車和裡面的品項改成很久以前動過的樣子（頁面只算超過一小時沒動的） */
  const backdate = async (cartId: string, hoursAgo: number) => {
    const pg = getContainer().resolve(ContainerRegistrationKeys.PG_CONNECTION)
    const at = new Date(Date.now() - hoursAgo * 60 * 60 * 1000)

    await pg.raw(
      `update cart set created_at = ?, updated_at = ? where id = ?`,
      [at, at, cartId]
    )
    await pg.raw(
      `update cart_line_item set created_at = ?, updated_at = ? where cart_id = ?`,
      [at, at, cartId]
    )
  }

  const readReport = async (query = "") =>
    (
      await api.get(`/admin/abandoned-carts${query}`, {
        headers: admin.headers,
      })
    ).data

  it("列出放著沒結帳的購物車：還在逛的、已經下單的都不算", async () => {
    const member = await registerCustomer(
      api,
      fixture,
      "cart-member@example.com"
    )

    // 訪客：放了兩件、填了收件資料、選了運送方式後離開
    const guestCart = await createCart(api, fixture, {
      email: "cart-guest@example.com",
      quantity: 2,
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    await backdate(guestCart.id, 5)

    // 會員：走到付款這一步後離開
    const memberCart = await createCart(api, fixture, {
      headers: member.headers,
      email: "cart-member@example.com",
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    await selectPayment(api, fixture, memberCart.id, PROVIDERS.bankTransfer, {
      headers: member.headers,
    })
    await backdate(memberCart.id, 30)

    // 剛剛才放進購物車：還在逛，不算
    await createCart(api, fixture, { email: "cart-browsing@example.com" })

    // 已經下單：不算
    const orderedCart = await createCart(api, fixture, {
      email: "cart-ordered@example.com",
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    await selectPayment(api, fixture, orderedCart.id, PROVIDERS.bankTransfer)
    const completed = await completeCart(api, fixture, orderedCart.id)
    expect(completed.status).toBe(200)
    await backdate(orderedCart.id, 5)

    const report = await readReport()

    expect(report.period_days).toBe(30)
    expect(report.periods).toEqual([7, 30, 90])
    expect(report.scan_limit_reached).toBe(false)
    expect(report.currency_code).toBe("twd")

    expect(report.summary).toMatchObject({
      carts: 2,
      quantity: 3,
      amount: 1500,
      member_carts: 1,
      guest_carts: 1,
    })
    expect(report.summary.by_stage).toEqual({
      cart: 0,
      address: 0,
      shipping: 1,
      payment: 1,
    })

    expect(report.products).toHaveLength(1)
    expect(report.products[0]).toMatchObject({
      product_id: fixture.productId,
      title: "測試上衣",
      carts: 2,
      quantity: 3,
      amount: 1500,
    })
    expect(report.products[0].variants).toEqual([
      { variant_id: fixture.variantId, title: "M", quantity: 3 },
    ])

    // 最近有動作的排前面
    expect(report.carts.map((cart: { id: string }) => cart.id)).toEqual([
      guestCart.id,
      memberCart.id,
    ])
    expect(report.carts[0]).toMatchObject({
      is_member: false,
      email: "cart-guest@example.com",
      stage: "shipping",
      quantity: 2,
      amount: 1000,
      lines: [{ title: "測試上衣", variant_title: "M", quantity: 2 }],
    })
    expect(report.carts[1]).toMatchObject({
      is_member: true,
      stage: "payment",
      quantity: 1,
    })
  })

  it("可以換統計期間，亂填的期間用預設的 30 天", async () => {
    // 每個測試開始前資料庫都會還原，所以這裡自己建一台 10 天前動過的購物車
    const cart = await createCart(api, fixture, {
      email: "cart-old@example.com",
    })
    await backdate(cart.id, 10 * 24)

    const week = await readReport("?days=7")
    expect(week.period_days).toBe(7)
    expect(week.summary.carts).toBe(0)

    const month = await readReport("?days=30")
    expect(month.period_days).toBe(30)
    expect(month.summary.carts).toBe(1)
    expect(month.carts[0].stage).toBe("address")

    expect((await readReport("?days=365")).period_days).toBe(30)
  })
})
