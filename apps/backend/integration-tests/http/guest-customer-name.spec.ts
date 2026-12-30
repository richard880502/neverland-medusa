import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { placeBankTransferOrder } from "../helpers/place-order"
import {
  httpSuite,
  registerCustomer,
  seedStore,
  waitFor,
  waitUntilIdle,
  type StoreFixture,
} from "../helpers/store"

// 測試購物車的收件人固定是「小明 王」（helpers/store.ts 的 createCart）
httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
  })

  const customerOf = async (orderId: string) => {
    const { data } = await getContainer()
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: [
          "customer.id",
          "customer.has_account",
          "customer.first_name",
          "customer.last_name",
        ],
        filters: { id: orderId },
      })

    return (data[0] as any)?.customer
  }

  it("訪客下單後，顧客資料會補上收件人姓名", async () => {
    const { id } = await placeBankTransferOrder(api, getContainer(), fixture, {
      email: "guest-name@example.com",
    })

    const customer = await waitFor(
      () => customerOf(id),
      (row) => !!row?.first_name
    )

    expect(customer.has_account).toBe(false)
    expect(customer.first_name).toBe("小明")
    expect(customer.last_name).toBe("王")
  })

  it("會員下單不會被改名", async () => {
    const member = await registerCustomer(
      api,
      fixture,
      "member-name@example.com"
    )

    const { id } = await placeBankTransferOrder(api, getContainer(), fixture, {
      headers: member.headers,
      email: "member-name@example.com",
    })
    await waitUntilIdle(getContainer())

    const customer = await customerOf(id)

    expect(customer.id).toBe(member.customerId)
    expect(customer.first_name).toBe("測試")
    expect(customer.last_name).toBeNull()
  })
})
