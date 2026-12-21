/**
 * 超商物流單：沒建成會補建，而且不管怎麼重試、重複觸發，綠界那邊都只有一張。
 * fakeEcpay 照 2026-12-16 在綠界測試站實測到的行為回應。
 */

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { ECPAY_LOGISTICS } from "../../src/modules/ecpay-logistics"
import { NEVERLAND_ERP_SYNC } from "../../src/modules/neverland-erp-sync"
import type NeverlandErpSyncModuleService from "../../src/modules/neverland-erp-sync/service"
import type EcpayLogisticsModuleService from "../../src/modules/ecpay-logistics/service"
import { calculateCheckMacValue } from "../../src/modules/ecpay-payment/lib/checkmacvalue"
import retryLogisticsOrdersJob from "../../src/jobs/retry-logistics-orders"
import { createLogisticsForOrderWorkflow } from "../../src/workflows/ecpay-logistics/create-logistics-for-order"
import { TEST_ENV, outgoingRequests, stubOutgoing } from "../helpers/env"
import { listOrders } from "../helpers/place-order"
import {
  completeCart,
  createAdmin,
  createCart,
  httpSuite,
  PROVIDERS,
  seedStore,
  selectPayment,
  waitFor,
  waitUntilIdle,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

type Mode =
  | "ok"
  /** 連不上 */
  | "down"
  /** 綠界建好了，但回覆沒送到我們這裡 */
  | "reply_lost"
  | "store_closed"
  | "rate_limited"

const withCmv = (params: Record<string, string>) =>
  new URLSearchParams({
    ...params,
    CheckMacValue: calculateCheckMacValue(
      params,
      TEST_ENV.ECPAY_LOGISTICS_HASH_KEY,
      TEST_ENV.ECPAY_LOGISTICS_HASH_IV,
      "MD5"
    ),
  }).toString()

function fakeEcpay() {
  const shipments = new Map<string, URLSearchParams>()
  const state = { mode: "ok" as Mode, queryDown: false }

  stubOutgoing((request) => {
    if (!request.url.includes("logistics-stage.ecpay.com.tw")) {
      return undefined
    }
    const params = new URLSearchParams(request.body)
    const tradeNo = params.get("MerchantTradeNo") ?? ""

    if (request.url.includes("QueryLogisticsTradeInfo")) {
      if (state.queryDown) return undefined
      if (!shipments.has(tradeNo)) {
        return new Response("0|找不到訂單", { status: 500 })
      }
      return new Response(
        withCmv({
          MerchantTradeNo: tradeNo,
          AllPayLogisticsID: "1718546",
          CVSPaymentNo: "F0012345",
          CVSValidationNo: "6789",
          LogisticsStatus: "300",
          LogisticsType: "CVS_UNIMARTC2C",
        })
      )
    }

    if (state.mode === "down") return undefined
    if (state.mode === "rate_limited") return new Response("", { status: 403 })
    if (shipments.has(tradeNo)) {
      return new Response("0|廠商訂單編號重覆，請重新設定")
    }
    if (state.mode === "store_closed") {
      return new Response("0|門市不存在，請重新選擇取貨門市")
    }

    shipments.set(tradeNo, params)
    if (state.mode === "reply_lost") return undefined

    return new Response(
      `1|${withCmv({
        MerchantTradeNo: tradeNo,
        AllPayLogisticsID: "1718546",
        CVSPaymentNo: "F0012345",
        CVSValidationNo: "6789",
        RtnCode: "300",
        RtnMsg: "訂單處理中",
      })}`
    )
  })

  return { shipments, state }
}

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { headers: Headers }
  let ecpay: ReturnType<typeof fakeEcpay>

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
  })

  beforeEach(() => {
    ecpay = fakeEcpay()
  })

  const service = () =>
    getContainer().resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  const placeOrder = async (
    provider: string = PROVIDERS.cod,
    shippingOptionId = fixture.shippingOptionIds.cvsUnimart
  ): Promise<string> => {
    const cart = await createCart(api, fixture, {
      shippingOptionId,
      metadata: {
        ecpay_cvs: {
          logistics_sub_type: "UNIMARTC2C",
          store_id: "131386",
          store_name: "測試門市",
        },
      },
    })
    await selectPayment(api, fixture, cart.id, provider)
    const { data } = await completeCart(api, fixture, cart.id)
    await waitUntilIdle(getContainer())
    return data.order.id
  }

  const attemptOf = async (orderId: string) =>
    (await service().listEcpayLogisticsAttempts({ order_id: orderId }))[0]

  const shipmentsOf = (orderId: string) =>
    service().listEcpayLogisticsOrders({ order_id: orderId })

  const panel = async (orderId: string) =>
    (
      await api.get(`/admin/orders/${orderId}/logistics`, {
        headers: admin.headers,
      })
    ).data

  const pressCreate = async (orderId: string) =>
    (
      await api.post(
        `/admin/orders/${orderId}/logistics`,
        {},
        { headers: admin.headers }
      )
    ).data

  /** 把時間往前撥，讓排程認為已經到了重試時間 */
  const rewind = (orderId: string, minutes: number) =>
    getContainer()
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)
      .raw(
        `update ecpay_logistics_attempt
         set next_attempt_at = next_attempt_at - ? * interval '1 minute',
             retry_started_at = retry_started_at - ? * interval '1 minute'
         where order_id = ?`,
        [minutes, minutes, orderId]
      )

  const runJob = () => retryLogisticsOrdersJob(getContainer())

  const bells = async (orderId: string): Promise<any[]> =>
    (getContainer().resolve(Modules.NOTIFICATION) as any).listNotifications({
      channel: "feed",
      resource_id: orderId,
      trigger_type: "logistics.failed",
    })

  const createRequests = () =>
    outgoingRequests.filter((request) => request.url.endsWith("/Express/Create"))

  it("貨到付款訂單成立後建好物流單", async () => {
    const orderId = await placeOrder()

    const [shipment] = await shipmentsOf(orderId)
    expect(shipment.cvs_payment_no).toBe("F0012345")
    expect((await attemptOf(orderId)).status).toBe("created")
    expect(await panel(orderId)).toMatchObject({ can_create: false })
  })

  it("連不到綠界時訂單照樣成立，恢復後排程自動補建", async () => {
    ecpay.state.mode = "down"
    const orderId = await placeOrder()

    expect(await attemptOf(orderId)).toMatchObject({
      status: "failed",
      attempts: 1,
      last_error: "連不到綠界，或沒有收到綠界的回覆。",
    })
    expect(await panel(orderId)).toMatchObject({
      can_create: true,
      attempt: { status: "failed", attempts: 1 },
    })

    ecpay.state.mode = "ok"
    await runJob()
    expect(await shipmentsOf(orderId)).toHaveLength(0) // 還沒到重試時間

    await rewind(orderId, 5)
    await runJob()

    expect(await shipmentsOf(orderId)).toHaveLength(1)
    expect(await attemptOf(orderId)).toMatchObject({
      status: "created",
      attempts: 2,
      last_error: null,
      next_attempt_at: null,
    })
    const params = [...ecpay.shipments.values()][0]
    expect(params.get("IsCollection")).toBe("Y")
    expect(params.get("CollectionAmount")).toBe("560")
    expect(await bells(orderId)).toHaveLength(0)
  })

  it("綠界其實建好了只是回覆沒收到：找回那一張，不會再建", async () => {
    ecpay.state.mode = "reply_lost"
    const orderId = await placeOrder()
    expect(ecpay.shipments.size).toBe(1)
    expect((await attemptOf(orderId)).status).toBe("failed")

    // 第一次連查詢也失敗，要留著下次再試
    ecpay.state.mode = "ok"
    ecpay.state.queryDown = true
    await rewind(orderId, 5)
    await runJob()
    expect((await attemptOf(orderId)).status).toBe("failed")

    ecpay.state.queryDown = false
    await rewind(orderId, 5)
    await runJob()

    const [shipment] = await shipmentsOf(orderId)
    expect(shipment).toMatchObject({
      merchant_trade_no: [...ecpay.shipments.keys()][0],
      all_pay_logistics_id: "1718546",
      cvs_payment_no: "F0012345",
      cvs_validation_no: "6789",
      current_rtn_code: "300",
    })
    expect(ecpay.shipments.size).toBe(1)
  })

  it("同時觸發好幾次也只建一張", async () => {
    ecpay.state.mode = "down"
    const orderId = await placeOrder()
    ecpay.state.mode = "ok"

    const results = await Promise.all([
      pressCreate(orderId),
      pressCreate(orderId),
      createLogisticsForOrderWorkflow(getContainer())
        .run({ input: { orderId, trigger: "auto" } })
        .then(({ result }) => result),
    ])

    expect(results.map(({ status }) => status).sort()).toEqual([
      "created",
      "skipped",
      "skipped",
    ])
    expect(ecpay.shipments.size).toBe(1)
    expect(await shipmentsOf(orderId)).toHaveLength(1)
  })

  it("綠界明確拒絕時不自動重試，通知店家一次；排除後可手動補建", async () => {
    ecpay.state.mode = "store_closed"
    const orderId = await placeOrder()

    expect(await attemptOf(orderId)).toMatchObject({
      status: "rejected",
      next_attempt_at: null,
    })
    const [bell, ...others] = await bells(orderId)
    expect(others).toHaveLength(0)
    expect(bell.data.description).toContain("門市不存在")

    const sent = createRequests().length
    await runJob()
    expect(createRequests()).toHaveLength(sent)

    ecpay.state.mode = "ok"
    expect(await pressCreate(orderId)).toMatchObject({ status: "created" })
    expect(await shipmentsOf(orderId)).toHaveLength(1)
  })

  it("超過 30 分鐘還沒建成時提醒一次，滿 24 小時停止", async () => {
    ecpay.state.mode = "down"
    const orderId = await placeOrder()

    await rewind(orderId, 35)
    await runJob()
    await rewind(orderId, 35)
    await runJob()
    expect(await bells(orderId)).toHaveLength(1)

    await rewind(orderId, 24 * 60)
    await runJob()
    expect(await attemptOf(orderId)).toMatchObject({
      status: "failed",
      next_attempt_at: null,
    })
    expect((await panel(orderId)).can_create).toBe(true)
  })

  it("被綠界限速時，等 30 分鐘才再試", async () => {
    ecpay.state.mode = "rate_limited"
    const orderId = await placeOrder()

    const attempt = await attemptOf(orderId)
    const waitMs =
      new Date(attempt.next_attempt_at!).getTime() -
      new Date(attempt.last_attempt_at!).getTime()
    expect(Math.round(waitMs / 60_000)).toBe(30)
  })

  it("訂單取消後不再補建", async () => {
    ecpay.state.mode = "down"
    const orderId = await placeOrder()
    await api.post(
      `/admin/orders/${orderId}/cancel`,
      {},
      { headers: admin.headers }
    )
    await waitUntilIdle(getContainer())

    ecpay.state.mode = "ok"
    await rewind(orderId, 5)
    await runJob()

    expect(ecpay.shipments.size).toBe(0)
    expect((await attemptOf(orderId)).next_attempt_at).toBeNull()
    expect(await panel(orderId)).toMatchObject({
      can_create: false,
      reason: "訂單已取消",
    })
  })

  it("銀行轉帳還沒收款不能建，確認收款後可以手動建", async () => {
    const orderId = await placeOrder(PROVIDERS.bankTransfer)

    expect(await panel(orderId)).toMatchObject({
      can_create: false,
      attempt: null,
    })
    expect(await pressCreate(orderId)).toMatchObject({ status: "skipped" })
    expect(ecpay.shipments.size).toBe(0)

    const { data } = await getContainer()
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: ["payment_collections.payments.id"],
        filters: { id: orderId },
      })
    await api.post(
      `/admin/payments/${data[0].payment_collections![0]!.payments![0]!.id}/capture`,
      {},
      { headers: admin.headers }
    )

    expect((await panel(orderId)).can_create).toBe(true)
    expect(await pressCreate(orderId)).toMatchObject({ status: "created" })
    const params = [...ecpay.shipments.values()][0]
    expect(params.get("IsCollection")).toBe("N")
  })

  it("綠界付款完成但建單失敗，付款不受影響，之後會補建", async () => {
    ecpay.state.mode = "down"
    const cart = await createCart(api, fixture, {
      shippingOptionId: fixture.shippingOptionIds.cvsUnimart,
      metadata: {
        ecpay_cvs: { logistics_sub_type: "UNIMARTC2C", store_id: "131386" },
      },
    })
    const session = await selectPayment(
      api,
      fixture,
      cart.id,
      PROVIDERS.ecpay,
      { data: { payment_method: "Credit" } }
    )
    const payload: Record<string, string> = {
      MerchantID: TEST_ENV.ECPAY_MERCHANT_ID,
      MerchantTradeNo: session.data.params.MerchantTradeNo,
      TradeNo: "2412160000000001",
      TradeAmt: "560",
      RtnCode: "1",
      RtnMsg: "交易成功",
      PaymentDate: "2026/12/16 12:00:00",
      PaymentType: "Credit_CreditCard",
      CustomField1: session.data.params.CustomField1,
    }
    await api.post(
      "/ecpay/callback",
      new URLSearchParams({
        ...payload,
        CheckMacValue: calculateCheckMacValue(
          payload,
          TEST_ENV.ECPAY_HASH_KEY,
          TEST_ENV.ECPAY_HASH_IV
        ),
      }).toString(),
      { headers: { "content-type": "application/x-www-form-urlencoded" } }
    )

    const [order] = await waitFor(
      () => listOrders(getContainer()),
      (orders) => orders.length > 0
    )
    await waitFor(
      () => attemptOf(order.id),
      (attempt) => attempt?.status === "failed"
    )
    await waitUntilIdle(getContainer())

    ecpay.state.mode = "ok"
    await rewind(order.id, 5)
    await runJob()

    expect(await shipmentsOf(order.id)).toHaveLength(1)
    const params = [...ecpay.shipments.values()][0]
    expect(params.get("IsCollection")).toBe("N")
    expect(params.get("GoodsAmount")).toBe("560")
  })

  it("含預購商品的訂單：不自動建物流單、不送 ERP，提醒店家，貨到後按鈕照常建", async () => {
    const products = getContainer().resolve(Modules.PRODUCT)
    await products.updateProductVariants(fixture.variantId, { allow_backorder: true })
    try {
      const orderId = await placeOrder()

      expect(createRequests()).toHaveLength(0)
      expect(await attemptOf(orderId)).toBeUndefined()
      expect(await panel(orderId)).toMatchObject({ can_create: true })

      // 整張都是預購：不留 ERP 同步紀錄，取消時也就不會去 ERP 沖銷
      const erpSyncs = await getContainer()
        .resolve<NeverlandErpSyncModuleService>(NEVERLAND_ERP_SYNC)
        .listErpOrderSyncs({ order_id: orderId })
      expect(erpSyncs).toHaveLength(0)

      const notifications = await (
        getContainer().resolve(Modules.NOTIFICATION) as any
      ).listNotifications({ channel: "feed", resource_id: orderId })
      expect(notifications.map((n: any) => n.data?.title)).toContain(
        "預購訂單：物流單待建立"
      )

      expect(await pressCreate(orderId)).toMatchObject({ status: "created" })
      const params = [...ecpay.shipments.values()][0]
      expect(params.get("IsCollection")).toBe("Y")
    } finally {
      await products.updateProductVariants(fixture.variantId, { allow_backorder: false })
    }
  })

  it("宅配訂單沒有物流單可以建", async () => {
    const orderId = await placeOrder(
      PROVIDERS.bankTransfer,
      fixture.shippingOptionIds.mainland
    )
    expect((await panel(orderId)).can_create).toBe(false)
  })
})
