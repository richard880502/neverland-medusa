import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows"

import { placeBankTransferOrder } from "../helpers/place-order"
import {
  httpSuite,
  registerCustomer,
  seedStore,
  type StoreFixture,
} from "../helpers/store"

const EMAIL = "guest@example.com"

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
  })

  const lookup = async (
    kind: "status" | "transfer",
    body: Record<string, unknown>
  ) => {
    const response = await api.post(`/store/order-${kind}/lookup`, body, {
      headers: fixture.storeHeaders,
    })

    return response.data
  }

  // 每一種錯法都要得到一模一樣的回應，才猜不出是編號錯還是信箱錯
  const wrongInputs = (orderCode: string): Record<string, unknown>[] => [
    { order_code: orderCode, email: "someone@example.com" },
    { order_code: `${orderCode.slice(0, -6)}AAAAAA`, email: EMAIL },
    { order_code: "1", email: EMAIL },
    { order_code: orderCode },
    { email: EMAIL },
    {},
    { order_code: [orderCode], email: EMAIL },
    { order_code: orderCode, email: { $ne: "" } },
  ]

  it("訪客用編號和信箱查得到訂單，回應不含個資", async () => {
    const { orderCode } = await placeBankTransferOrder(
      api,
      getContainer(),
      fixture,
      { email: EMAIL }
    )
    const { order } = await lookup("status", {
      order_code: orderCode.toLowerCase(),
      email: `  ${EMAIL.toUpperCase()} `,
    })

    expect(order.order_code).toBe(orderCode)
    expect(order.items).toHaveLength(1)
    const text = JSON.stringify(order)
    for (const secret of [EMAIL, "0912345678", "測試路"]) {
      expect(text).not.toContain(secret)
    }
  })

  it("查詢訂單時，哪裡填錯都得到一樣的回應", async () => {
    const { orderCode } = await placeBankTransferOrder(
      api,
      getContainer(),
      fixture,
      { email: EMAIL }
    )
    for (const body of wrongInputs(orderCode)) {
      expect(await lookup("status", body)).toEqual({ order: null })
    }
  })

  it("認領訂單時，資料正確才拿得到訂單，填錯都得到一樣的回應", async () => {
    const { id, orderCode } = await placeBankTransferOrder(
      api,
      getContainer(),
      fixture,
      { email: EMAIL }
    )
    expect(
      await lookup("transfer", { order_code: orderCode, email: EMAIL })
    ).toEqual({ order_id: id })

    for (const body of wrongInputs(orderCode)) {
      expect(await lookup("transfer", body)).toEqual({ order_id: null })
    }
  })

  it("會員的訂單不能被認領", async () => {
    const email = "member@example.com"
    const { headers } = await registerCustomer(api, fixture, email)
    const { orderCode } = await placeBankTransferOrder(
      api,
      getContainer(),
      fixture,
      { headers, email }
    )
    expect(await lookup("transfer", { order_code: orderCode, email })).toEqual({
      order_id: null,
    })
  })

  it("已取消的訂單不能被認領", async () => {
    const { id, orderCode } = await placeBankTransferOrder(
      api,
      getContainer(),
      fixture,
      { email: EMAIL }
    )
    await cancelOrderWorkflow(getContainer()).run({ input: { order_id: id } })

    expect(
      await lookup("transfer", { order_code: orderCode, email: EMAIL })
    ).toEqual({ order_id: null })
  })

  it.each([
    ["/store/ecpay/payment-info", { payment_session_id: "order_123" }],
    ["/store/ecpay/order-by-merchant-trade-no", {}],
  ])("%s 參數不合格就拒絕", async (url, params) => {
    const response = await api.get(url, {
      headers: fixture.storeHeaders,
      params,
      validateStatus: () => true,
    })
    expect(response.status).toBe(400)
  })
})
