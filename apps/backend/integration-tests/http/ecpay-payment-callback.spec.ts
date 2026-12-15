import type { IPaymentModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import {
  calculateCheckMacValue,
  verifyCheckMacValue,
} from "../../src/modules/ecpay-payment/lib/checkmacvalue"
import { TEST_ENV } from "../helpers/env"
import { listOrders } from "../helpers/place-order"
import {
  createCart,
  httpSuite,
  PROVIDERS,
  seedStore,
  selectPayment,
  waitFor,
  type StoreFixture,
} from "../helpers/store"

const { ECPAY_HASH_KEY: KEY, ECPAY_HASH_IV: IV } = TEST_ENV

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
  })

  const startPayment = async (paymentMethod = "Credit") => {
    const cart = await createCart(api, fixture, {
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })

    return selectPayment(api, fixture, cart.id, PROVIDERS.ecpay, {
      data: { payment_method: paymentMethod },
    })
  }

  const payloadFor = (session: any, overrides: Record<string, string> = {}) => ({
    MerchantID: "3002607",
    MerchantTradeNo: session.data.params.MerchantTradeNo,
    TradeNo: "2412150000000001",
    TradeAmt: "600",
    RtnCode: "1",
    RtnMsg: "交易成功",
    PaymentDate: "2026/12/15 12:00:00",
    PaymentType: "Credit_CreditCard",
    CustomField1: session.data.params.CustomField1,
    ...overrides,
  })

  const signed = (payload: Record<string, string>, key = KEY, iv = IV) => ({
    ...payload,
    CheckMacValue: calculateCheckMacValue(payload, key, iv),
  })

  // 綠界不論簽章真假都會收到 1|OK，所以每個測試都要另外查實際結果
  const notify = async (payload: Record<string, string>) => {
    const response = await api.post(
      "/ecpay/callback",
      new URLSearchParams(payload).toString(),
      { headers: { "content-type": "application/x-www-form-urlencoded" } }
    )
    expect(response.status).toBe(200)
    expect(response.data).toBe("1|OK")
  }

  // 路由先回應才處理，要等一下才能斷定「什麼都沒發生」
  const settle = () => new Promise((resolve) => setTimeout(resolve, 800))

  const captured = (order: any): number[] =>
    order.payment_collections.flatMap((collection: any) =>
      (collection.payments ?? []).flatMap((payment: any) =>
        (payment.captures ?? []).map((capture: any) => Number(capture.amount))
      )
    )

  const waitForCapturedOrder = () =>
    waitFor(
      () => listOrders(getContainer()),
      (orders) => orders.length > 0 && captured(orders[0]).length > 0
    )

  const expectUntouched = async (session: any) => {
    await settle()
    expect(await listOrders(getContainer())).toHaveLength(0)

    const payments = getContainer().resolve<IPaymentModuleService>(
      Modules.PAYMENT
    )
    expect((await payments.retrievePaymentSession(session.id)).status).toBe(
      "pending"
    )
  }

  it("送去綠界的表單金額正確、簽章有效", async () => {
    const { data } = await startPayment()

    expect(new URL(data.action_url).hostname).toBe("payment-stage.ecpay.com.tw")
    expect(Number(data.params.TotalAmount)).toBe(600)
    expect(verifyCheckMacValue(data.params, KEY, IV)).toBe(true)
  })

  it("偽造簽章不會讓訂單成立", async () => {
    const session = await startPayment()
    await notify({ ...payloadFor(session), CheckMacValue: "A".repeat(64) })
    await expectUntouched(session)
  })

  it("沒有簽章不會讓訂單成立", async () => {
    const session = await startPayment()
    await notify(payloadFor(session))
    await expectUntouched(session)
  })

  it("簽完再竄改金額不會讓訂單成立", async () => {
    const session = await startPayment()
    await notify({ ...signed(payloadFor(session)), TradeAmt: "1" })
    await expectUntouched(session)
  })

  it("用別人的金鑰簽不會讓訂單成立", async () => {
    const session = await startPayment()
    await notify(signed(payloadFor(session), "0".repeat(16)))
    await expectUntouched(session)
  })

  it("JSON 格式的偽造回呼不會讓訂單成立", async () => {
    const session = await startPayment()
    await api.post("/ecpay/callback", {
      ...payloadFor(session),
      CheckMacValue: "A".repeat(64),
    })
    await expectUntouched(session)
  })

  it("正確的付款通知會成立訂單並收款", async () => {
    const session = await startPayment()
    await notify(signed(payloadFor(session)))

    const orders = await waitForCapturedOrder()
    expect(orders).toHaveLength(1)
    expect(captured(orders[0])).toEqual([600])
  })

  it("綠界重送同一則通知，不會重複成立或重複收款", async () => {
    const session = await startPayment()
    const payload = signed(payloadFor(session))
    await notify(payload)
    await waitForCapturedOrder()
    await notify(payload)
    await settle()

    const orders = await listOrders(getContainer())
    expect(orders).toHaveLength(1)
    expect(captured(orders[0])).toEqual([600])
  })

  it("刷卡失敗的通知不會成立訂單", async () => {
    const session = await startPayment()
    await notify(
      signed(payloadFor(session, { RtnCode: "10100058", RtnMsg: "付款失敗" }))
    )
    await settle()
    expect(await listOrders(getContainer())).toHaveLength(0)
  })

  it("ATM 取號先成立未付款訂單，繳費後才收款", async () => {
    const session = await startPayment("ATM")
    await notify(
      signed(
        payloadFor(session, {
          RtnCode: "2",
          RtnMsg: "Get VirtualAccount Succeeded",
          PaymentType: "ATM_LAND",
          BankCode: "118",
          vAccount: "9103522175887271",
          ExpireDate: "2026/12/18",
        })
      )
    )

    const pending = await waitFor(
      () => listOrders(getContainer()),
      (orders) => orders.length > 0
    )
    await settle()
    expect(pending).toHaveLength(1)
    expect(captured((await listOrders(getContainer()))[0])).toEqual([])

    await notify(signed(payloadFor(session, { PaymentType: "ATM_LAND" })))

    const paid = await waitForCapturedOrder()
    expect(paid).toHaveLength(1)
    expect(captured(paid[0])).toEqual([600])
  })
})
