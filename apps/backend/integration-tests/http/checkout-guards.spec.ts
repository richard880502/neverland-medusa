import { outgoingRequests, stubOutgoing } from "../helpers/env"
import { listOrders } from "../helpers/place-order"
import {
  completeCart,
  createCart,
  httpSuite,
  PROVIDERS,
  seedStore,
  selectPayment,
  waitFor,
  type StoreFixture,
} from "../helpers/store"

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
  })

  const checkout = async (
    providerId: string,
    options: Parameters<typeof createCart>[2]
  ) => {
    const cart = await createCart(api, fixture, options)
    await selectPayment(api, fixture, cart.id, providerId)

    return completeCart(api, fixture, cart.id)
  }

  const expectRejected = async (
    response: { status: number; data: any },
    message: string
  ) => {
    expect(JSON.stringify(response.data)).toContain(message)
    expect(response.status).toBe(400)
    expect(await listOrders(getContainer())).toHaveLength(0)
  }

  // 擋在哪一步都可以（選運送方式、付款或結帳），重點是訂單不能成立
  const expectNeverAnOrder = async (attempt: () => Promise<unknown>) => {
    await attempt().catch((error) => {
      expect(error.response?.status).toBe(400)
    })
    expect(await listOrders(getContainer())).toHaveLength(0)
  }

  it("正式站不能用測試付款", async () => {
    const response = await checkout(PROVIDERS.test, {
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    await expectRejected(response, "此付款方式目前不開放")
  })

  it("貨到付款不能配宅配", async () => {
    const response = await checkout(PROVIDERS.cod, {
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    await expectRejected(response, "貨到付款僅限超商取貨")
  })

  it("貨到付款一定要先選門市", async () => {
    const response = await checkout(PROVIDERS.cod, {
      shippingOptionId: fixture.shippingOptionIds.cvsUnimart,
    })
    await expectRejected(response, "請先選擇取貨門市")
  })

  it("門市和運送方式要是同一家超商", async () => {
    const response = await checkout(PROVIDERS.cod, {
      shippingOptionId: fixture.shippingOptionIds.cvsUnimart,
      metadata: {
        ecpay_cvs: { logistics_sub_type: "FAMIC2C", store_id: "123456" },
      },
    })
    await expectRejected(response, "超商類型不一致")
  })

  it("貨到付款成立後，用訂單總額向綠界建代收物流單", async () => {
    stubOutgoing(() => new Response("0|測試不建單"))

    const response = await checkout(PROVIDERS.cod, {
      shippingOptionId: fixture.shippingOptionIds.cvsUnimart,
      metadata: {
        ecpay_cvs: {
          logistics_sub_type: "UNIMARTC2C",
          store_id: "131386",
          store_name: "測試門市",
        },
      },
    })
    expect(response.data.type).toBe("order")
    expect(response.data.order.total).toBe(560)

    const request = await waitFor(
      async () =>
        outgoingRequests.find((entry) =>
          entry.url.includes("logistics-stage.ecpay.com.tw")
        ),
      (entry) => !!entry
    )
    const params = new URLSearchParams(request?.body)
    expect(params.get("IsCollection")).toBe("Y")
    expect(params.get("CollectionAmount")).toBe("560")
    expect(params.get("GoodsAmount")).toBe("560")
    expect(params.get("ReceiverStoreID")).toBe("131386")
  })

  it("銀行轉帳配宅配可以成立訂單", async () => {
    const response = await checkout(PROVIDERS.bankTransfer, {
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    expect(response.data.type).toBe("order")
    expect(response.data.order.total).toBe(600)
  })

  it("外島地址不能用本島運費", async () => {
    await expectNeverAnOrder(() =>
      checkout(PROVIDERS.bankTransfer, {
        postalCode: "880",
        shippingOptionId: fixture.shippingOptionIds.mainland,
      })
    )
  })

  // 選付款方式和結帳各有一道檢查，所以兩個時間點都要試
  it.each(["選付款之前", "選付款之後"])(
    "選完本島運費，%s改成外島地址也不行",
    async (moment) => {
      const moveToIsland = (cartId: string) =>
        api.post(
          `/store/carts/${cartId}`,
          {
            shipping_address: {
              first_name: "小明",
              last_name: "王",
              address_1: "中正路 1 號",
              city: "澎湖縣",
              country_code: "tw",
              postal_code: "880",
              phone: "0912345678",
            },
          },
          { headers: fixture.storeHeaders }
        )

      await expectNeverAnOrder(async () => {
        const cart = await createCart(api, fixture, {
          shippingOptionId: fixture.shippingOptionIds.mainland,
        })
        if (moment === "選付款之前") await moveToIsland(cart.id)
        await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer)
        if (moment === "選付款之後") await moveToIsland(cart.id)

        const response = await completeCart(api, fixture, cart.id)
        expect(response.status).toBe(400)
      })
    }
  )

  it("外島地址配外島運費可以成立訂單", async () => {
    const response = await checkout(PROVIDERS.bankTransfer, {
      postalCode: "880",
      shippingOptionId: fixture.shippingOptionIds.island,
    })
    expect(response.data.type).toBe("order")
    expect(response.data.order.total).toBe(720)
  })

  it.each([
    ["100", "mainland", "island"],
    ["880", "island", "mainland"],
  ] as const)(
    "郵遞區號 %s 只列出對應的宅配運費",
    async (postalCode, shown, hidden) => {
      const cart = await createCart(api, fixture, { postalCode })
      const { data } = await api.get("/store/shipping-options", {
        headers: fixture.storeHeaders,
        params: { cart_id: cart.id },
      })
      const ids = data.shipping_options.map((option: { id: string }) => option.id)

      expect(ids).toContain(fixture.shippingOptionIds[shown])
      expect(ids).not.toContain(fixture.shippingOptionIds[hidden])
    }
  )

  it("買的數量超過庫存不能成立訂單", async () => {
    await expectNeverAnOrder(() =>
      checkout(PROVIDERS.bankTransfer, {
        quantity: 101,
        shippingOptionId: fixture.shippingOptionIds.mainland,
      })
    )
  })
})
