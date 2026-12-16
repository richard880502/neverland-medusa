/**
 * 付款通知遺失的補救：排程主動問綠界，把「客人付了、我們沒有訂單」的筆記下來。
 * QueryTradeInfo 的回應照 2026-12-16 在綠界測試站實測到的 URL-encoded 格式回應。
 */

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { calculateCheckMacValue } from "../../src/modules/ecpay-payment/lib/checkmacvalue"
import { ECPAY_PAYMENT_ATTEMPTS } from "../../src/modules/ecpay-payment-attempts"
import type EcpayPaymentAttemptsModuleService from "../../src/modules/ecpay-payment-attempts/service"
import reconcileEcpayPaymentsJob from "../../src/jobs/reconcile-ecpay-payments"
import { settleEcpayPayment } from "../../src/workflows/ecpay/settle-payment"
import { TEST_ENV, outgoingRequests, stubOutgoing } from "../helpers/env"
import { listOrders } from "../helpers/place-order"
import {
  createCart,
  httpSuite,
  PROVIDERS,
  seedStore,
  selectPayment,
  waitFor,
  waitUntilIdle,
  type StoreFixture,
} from "../helpers/store"

type Mode =
  | "paid"
  /** 綠界查得到，但說還沒付 */
  | "unpaid"
  /** 綠界說已付款，金額卻跟訂單不同 */
  | "wrong_amount"
  /** 綠界回一個我們看不懂的 TradeStatus（實測：時鐘不符） */
  | "unclear"
  /** 連不上 */
  | "down"

const { ECPAY_HASH_KEY: KEY, ECPAY_HASH_IV: IV } = TEST_ENV

const timeOf = (value: Date | string | null): number => new Date(value ?? 0).getTime()

function fakeEcpay() {
  const state = { mode: "paid" as Mode }

  stubOutgoing((request) => {
    if (
      !request.url.includes(
        "payment-stage.ecpay.com.tw/Cashier/QueryTradeInfo"
      )
    ) {
      return undefined
    }
    // undefined = 連不上綠界，這筆只能留到下次再問
    if (state.mode === "down") return undefined

    const params = new URLSearchParams(request.body)
    return new Response(
      new URLSearchParams({
        MerchantTradeNo: params.get("MerchantTradeNo") ?? "",
        TradeNo: "2412150000000001",
        TradeAmt: state.mode === "wrong_amount" ? "1" : "600",
        TradeStatus:
          state.mode === "unpaid"
            ? "0"
            : state.mode === "unclear"
              ? "10200084"
              : "1",
        PaymentDate: "2026/12/15 12:00:00",
        PaymentType: "Credit_CreditCard",
      }).toString()
    )
  })

  return state
}

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let ecpay: ReturnType<typeof fakeEcpay>

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
  })

  beforeEach(() => {
    ecpay = fakeEcpay()
  })

  const service = () =>
    getContainer().resolve<EcpayPaymentAttemptsModuleService>(
      ECPAY_PAYMENT_ATTEMPTS
    )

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

  const signed = (payload: Record<string, string>) => ({
    ...payload,
    CheckMacValue: calculateCheckMacValue(payload, KEY, IV),
  })

  const notify = async (payload: Record<string, string>) => {
    const response = await api.post(
      "/ecpay/callback",
      new URLSearchParams(payload).toString(),
      { headers: { "content-type": "application/x-www-form-urlencoded" } }
    )
    expect(response.status).toBe(200)
    expect(response.data).toBe("1|OK")
  }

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

  const settle = () => waitUntilIdle(getContainer())

  const attemptsOf = (merchantTradeNo: string) =>
    service().listEcpayPaymentAttempts({ merchant_trade_no: merchantTradeNo })

  const attemptOf = async (merchantTradeNo: string) =>
    (await attemptsOf(merchantTradeNo))[0]

  /** 把下次檢查時間往前撥，讓排程認為已經到了該問綠界的時間 */
  const due = (id: string) =>
    service().updateEcpayPaymentAttempts({
      id,
      next_check_at: new Date(Date.now() - 60_000),
    })

  const runJob = () => reconcileEcpayPaymentsJob(getContainer())

  const ageAttempt = (id: string, hours: number) =>
    getContainer()
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)
      .raw(
        `update ecpay_payment_attempt
         set created_at = now() - ? * interval '1 hour'
         where id = ?`,
        [hours, id]
      )

  const bells = async (merchantTradeNo: string): Promise<any[]> =>
    (getContainer().resolve(Modules.NOTIFICATION) as any).listNotifications({
      channel: "feed",
      resource_id: merchantTradeNo,
      trigger_type: "ecpay.payment_without_order",
    })

  const queryCalls = () =>
    outgoingRequests.filter((request) =>
      request.url.includes("Cashier/QueryTradeInfo")
    )

  it("選綠界付款方式時留下一筆待確認的付款紀錄", async () => {
    const { data } = await startPayment()
    const no: string = data.params.MerchantTradeNo

    const attempts = await attemptsOf(no)
    expect(attempts).toHaveLength(1)
    expect(attempts[0]).toMatchObject({
      merchant_trade_no: no,
      amount: 600,
      status: "open",
    })
    expect(timeOf(attempts[0].next_check_at)).toBeGreaterThan(Date.now())
  })

  it("客人已付款但通知遺失：排程補成立訂單並收款", async () => {
    ecpay.mode = "paid"
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    await due((await attemptOf(no)).id)

    await runJob()

    const orders = await waitForCapturedOrder()
    expect(orders).toHaveLength(1)
    expect(captured(orders[0])).toEqual([600])
    expect(await attemptOf(no)).toMatchObject({
      status: "settled",
      next_check_at: null,
    })
  })

  it("補完訂單後綠界的通知才送到：不會重複成立或重複收款", async () => {
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    await due((await attemptOf(no)).id)
    await runJob()

    await notify(signed(payloadFor(session)))
    await settle()

    const orders = await listOrders(getContainer())
    expect(orders).toHaveLength(1)
    expect(captured(orders[0])).toEqual([600])
  })

  it("通知先送到：排程不會再去問綠界，紀錄直接結案", async () => {
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    await notify(signed(payloadFor(session)))
    await waitForCapturedOrder()

    const before = queryCalls().length
    await due((await attemptOf(no)).id)
    await runJob()

    expect(queryCalls()).toHaveLength(before)
    expect(await attemptOf(no)).toMatchObject({
      status: "settled",
      next_check_at: null,
    })
  })

  it("還沒付款：不成立訂單，放超過一天才停止追問", async () => {
    ecpay.mode = "unpaid"
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    const { id } = await attemptOf(no)

    await due(id)
    await runJob()

    expect(await listOrders(getContainer())).toHaveLength(0)
    const retry = await attemptOf(no)
    expect(retry).toMatchObject({ status: "open", checks: 1 })
    expect(timeOf(retry.next_check_at)).toBeGreaterThan(Date.now())

    await ageAttempt(id, 25)
    await due(id)
    await runJob()

    expect(await listOrders(getContainer())).toHaveLength(0)
    expect(await attemptOf(no)).toMatchObject({
      status: "closed",
      next_check_at: null,
    })
  })

  it("連不上綠界：什麼都不動，留著下次再問", async () => {
    ecpay.mode = "down"
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    const { id } = await attemptOf(no)

    await due(id)
    await runJob()

    expect(await listOrders(getContainer())).toHaveLength(0)
    const attempt = await attemptOf(no)
    expect(attempt).toMatchObject({ status: "open", checks: 0 })
    expect(attempt.last_error).toBeTruthy()
    expect(timeOf(attempt.next_check_at)).toBeGreaterThan(Date.now())
  })

  it("綠界給出不明的 TradeStatus：不成立訂單，也不累計查詢次數", async () => {
    ecpay.mode = "unclear"
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    const { id } = await attemptOf(no)

    await due(id)
    await runJob()

    expect(await listOrders(getContainer())).toHaveLength(0)
    const attempt = await attemptOf(no)
    expect(attempt).toMatchObject({ status: "open", checks: 0 })
    expect(attempt.last_error).toContain("10200084")
    expect(timeOf(attempt.next_check_at)).toBeGreaterThan(Date.now())
  })

  it("客人重選過付款方式、舊編號卻已付款：不補單，只提醒一次", async () => {
    const cart = await createCart(api, fixture, {
      shippingOptionId: fixture.shippingOptionIds.mainland,
    })
    const first = await selectPayment(api, fixture, cart.id, PROVIDERS.ecpay, {
      data: { payment_method: "Credit" },
    })
    await selectPayment(api, fixture, cart.id, PROVIDERS.ecpay, {
      data: { payment_method: "Credit" },
    })

    const no: string = first.data.params.MerchantTradeNo
    const { id } = await attemptOf(no)
    await due(id)
    await runJob()

    expect(await listOrders(getContainer())).toHaveLength(0)
    expect(await attemptOf(no)).toMatchObject({
      status: "attention",
      next_check_at: null,
      last_error: "付款後購物車已重新選擇付款方式",
    })
    expect(await bells(no)).toHaveLength(1)

    // 再敲一次時間、再跑一次，也不能重複提醒
    await due(id)
    await runJob()
    expect(await bells(no)).toHaveLength(1)
  })

  it("綠界回報的金額跟訂單不同：不補單，通知後台", async () => {
    ecpay.mode = "wrong_amount"
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    const { id } = await attemptOf(no)

    await due(id)
    await runJob()

    expect(await listOrders(getContainer())).toHaveLength(0)
    expect(await attemptOf(no)).toMatchObject({
      status: "attention",
      last_error: "綠界金額與訂單不同",
    })
    expect(await bells(no)).toHaveLength(1)
  })

  it("通知和排程同時跑：還是只有一張訂單、一次收款", async () => {
    const session = await startPayment()
    const no: string = session.data.params.MerchantTradeNo
    const { id } = await attemptOf(no)
    await due(id)

    await Promise.all([
      notify(signed(payloadFor(session))),
      runJob(),
    ])
    await settle()

    const orders = await waitForCapturedOrder()
    expect(orders).toHaveLength(1)
    expect(captured(orders[0])).toEqual([600])
    expect(await attemptOf(no)).toMatchObject({ status: "settled" })
  })

  it("同一筆付款同時處理兩次：只有一次真的執行", async () => {
    const session = await startPayment()
    const input = {
      sessionId: session.id,
      merchantTradeNo: session.data.params.MerchantTradeNo,
      ecpayTradeNo: "2412150000000001",
      amount: 600,
      rtnCode: "1",
      rtnMsg: "交易成功",
    }

    const results = await Promise.all([
      settleEcpayPayment(getContainer(), input),
      settleEcpayPayment(getContainer(), input),
    ])

    expect(results.map((result) => result.alreadySettled).sort()).toEqual([
      false,
      true,
    ])
    expect(results[0].orderId).toBe(results[1].orderId)
  })
})
