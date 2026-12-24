/**
 * 有綠界物流單的訂單，Medusa 的出貨狀態會跟著綠界貨態走；手動操作照常可用。
 * 規則見 src/workflows/ecpay-logistics/sync-order-fulfillment.ts。
 *
 * 升級 Medusa 後這個檔沒過，先看建立出貨／標記寄出／標記送達三個 workflow 的
 * 用法有沒有變。
 */

import { Modules } from "@medusajs/framework/utils"

import recheckStaleLogisticsOrdersJob from "../../src/jobs/recheck-stale-logistics-orders"
import { ECPAY_LOGISTICS } from "../../src/modules/ecpay-logistics"
import type EcpayLogisticsModuleService from "../../src/modules/ecpay-logistics/service"
import { fakeEcpay, signLogistics } from "../helpers/fake-ecpay-logistics"
import {
  completeCart,
  createAdmin,
  createCart,
  httpSuite,
  PROVIDERS,
  seedStore,
  selectPayment,
  waitUntilIdle,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { headers: Headers }
  let ecpay: ReturnType<typeof fakeEcpay>
  let clock = 0

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
  })

  beforeEach(() => {
    ecpay = fakeEcpay()
  })

  const service = () =>
    getContainer().resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  /** 貨到付款＋7-ELEVEN 取貨：訂單成立時就會建好物流單 */
  const placeOrder = async (): Promise<string> => {
    const cart = await createCart(api, fixture, {
      shippingOptionId: fixture.shippingOptionIds.cvsUnimart,
      metadata: {
        ecpay_cvs: {
          logistics_sub_type: "UNIMARTC2C",
          store_id: "131386",
          store_name: "測試門市",
        },
      },
    })
    await selectPayment(api, fixture, cart.id, PROVIDERS.cod)
    const { data } = await completeCart(api, fixture, cart.id)
    await waitUntilIdle(getContainer())
    return data.order.id
  }

  const shipmentOf = async (orderId: string) =>
    (await service().listEcpayLogisticsOrders({ order_id: orderId }))[0]

  /** 綠界送來一筆貨態通知；每次的時間都比上一次晚一分鐘 */
  const ecpaySays = async (orderId: string, rtnCode: string) => {
    const shipment = await shipmentOf(orderId)
    clock += 1
    const response = await api.post(
      "/ecpay/logistics/notify",
      signLogistics({
        MerchantID: "2000933",
        MerchantTradeNo: shipment.merchant_trade_no,
        AllPayLogisticsID: shipment.all_pay_logistics_id as string,
        LogisticsType: "CVS",
        LogisticsSubType: "UNIMARTC2C",
        RtnCode: rtnCode,
        RtnMsg: "測試",
        UpdateStatusDate: `2026/12/24 10:${String(clock).padStart(2, "0")}:00`,
      }),
      { headers: { "content-type": "application/x-www-form-urlencoded" } }
    )
    expect(response.data).toBe("1|OK")
    await waitUntilIdle(getContainer())
  }

  const adminOrder = async (orderId: string) =>
    (
      await api.get(
        `/admin/orders/${orderId}?fields=id,fulfillment_status,*fulfillments,*fulfillments.labels,*items`,
        { headers: admin.headers }
      )
    ).data.order

  const fulfillmentStatus = async (orderId: string): Promise<string> =>
    (await adminOrder(orderId)).fulfillment_status

  const shippedEmails = async (orderId: string): Promise<any[]> =>
    (getContainer().resolve(Modules.NOTIFICATION) as any).listNotifications({
      channel: "email",
      resource_id: orderId,
      template: "order-shipped",
    })

  const bells = async (orderId: string): Promise<any[]> =>
    (getContainer().resolve(Modules.NOTIFICATION) as any).listNotifications({
      channel: "feed",
      resource_id: orderId,
      trigger_type: "logistics.sync_failed",
    })

  /** 店家在後台手動建立出貨並標記寄出（走 Medusa 自己的 API） */
  const shipByHand = async (orderId: string) => {
    const order = await adminOrder(orderId)
    const items = order.items.map((item: any) => ({
      id: item.id,
      quantity: item.quantity,
    }))
    await api.post(
      `/admin/orders/${orderId}/fulfillments`,
      { items, location_id: fixture.stockLocationId },
      { headers: admin.headers }
    )
    const [fulfillment] = (await adminOrder(orderId)).fulfillments
    await api.post(
      `/admin/orders/${orderId}/fulfillments/${fulfillment.id}/shipments`,
      { items },
      { headers: admin.headers }
    )
    await waitUntilIdle(getContainer())
  }

  it("賣家到門市寄件後自動標記寄出、寄一封出貨信；取貨後標記送達", async () => {
    const orderId = await placeOrder()
    expect(await fulfillmentStatus(orderId)).toBe("not_fulfilled")

    await ecpaySays(orderId, "2068")

    const shipped = await adminOrder(orderId)
    expect(shipped.fulfillment_status).toBe("shipped")
    expect(shipped.fulfillments).toHaveLength(1)
    expect(shipped.fulfillments[0].labels[0].tracking_number).toBe("F00123456789")
    expect((await shipmentOf(orderId)).semantic_stage).toBe("shipped")
    expect(await shippedEmails(orderId)).toHaveLength(1)

    await ecpaySays(orderId, "2073")

    expect(await fulfillmentStatus(orderId)).toBe("shipped")
    expect((await shipmentOf(orderId)).semantic_stage).toBe("arrived")
    expect(await shippedEmails(orderId)).toHaveLength(1)

    await ecpaySays(orderId, "2067")

    const delivered = await adminOrder(orderId)
    expect(delivered.fulfillment_status).toBe("delivered")
    expect(delivered.fulfillments).toHaveLength(1)
    expect((await shipmentOf(orderId)).semantic_stage).toBe("picked_up")
    expect(await shippedEmails(orderId)).toHaveLength(1)
    expect(await bells(orderId)).toHaveLength(0)
  })

  it("店家先手動寄出：之後不重做、不再寄第二封信，取貨時只補標記送達", async () => {
    const orderId = await placeOrder()
    await shipByHand(orderId)
    expect(await fulfillmentStatus(orderId)).toBe("shipped")
    const emailsAfterManual = (await shippedEmails(orderId)).length
    expect(emailsAfterManual).toBe(1)

    await ecpaySays(orderId, "2068")
    await ecpaySays(orderId, "2073")

    expect((await adminOrder(orderId)).fulfillments).toHaveLength(1)
    expect(await shippedEmails(orderId)).toHaveLength(emailsAfterManual)

    await ecpaySays(orderId, "2067")

    expect(await fulfillmentStatus(orderId)).toBe("delivered")
    expect(await shippedEmails(orderId)).toHaveLength(emailsAfterManual)
  })

  it("前面的通知都漏掉、直接收到已取貨：一次補到送達，不寄信", async () => {
    const orderId = await placeOrder()

    await ecpaySays(orderId, "2067")

    expect(await fulfillmentStatus(orderId)).toBe("delivered")
    expect(await shippedEmails(orderId)).toHaveLength(0)
  })

  it("包裹退回時不動訂單的出貨狀態", async () => {
    const orderId = await placeOrder()
    await ecpaySays(orderId, "2068")

    await ecpaySays(orderId, "2074")

    expect(await fulfillmentStatus(orderId)).toBe("shipped")
    expect((await shipmentOf(orderId)).semantic_stage).toBe("delivery_failed")
  })

  it("還在處理中、或代碼不代表進度時什麼都不做", async () => {
    const orderId = await placeOrder()

    await ecpaySays(orderId, "2101")

    expect(await fulfillmentStatus(orderId)).toBe("not_fulfilled")
    expect((await shipmentOf(orderId)).semantic_stage).toBeNull()
    expect(await shippedEmails(orderId)).toHaveLength(0)
  })

  it("同步失敗：貨態照樣記錄、鈴鐺提醒一次；問題排除後排程補上", async () => {
    const orderId = await placeOrder()
    const inventory = getContainer().resolve(Modules.INVENTORY) as any
    const [item] = (await adminOrder(orderId)).items
    const reservations = await inventory.listReservationItems({
      line_item_id: item.id,
    })
    expect(reservations).toHaveLength(1)
    await inventory.deleteReservationItems(reservations.map((r: any) => r.id))

    await ecpaySays(orderId, "2068")
    await ecpaySays(orderId, "2073")

    expect(await shipmentOf(orderId)).toMatchObject({
      current_rtn_code: "2073",
      semantic_stage: "arrived",
    })
    expect(await fulfillmentStatus(orderId)).toBe("not_fulfilled")
    const alerts = await bells(orderId)
    expect(alerts.map((alert) => alert.data.title)).toEqual([
      "出貨狀態沒有自動更新",
    ])

    await inventory.createReservationItems([
      {
        line_item_id: item.id,
        inventory_item_id: reservations[0].inventory_item_id,
        location_id: reservations[0].location_id,
        quantity: reservations[0].quantity,
      },
    ])
    ecpay.state.queryStatus = "2073"
    await recheckStaleLogisticsOrdersJob(getContainer())
    await waitUntilIdle(getContainer())

    expect(await fulfillmentStatus(orderId)).toBe("shipped")
    expect(await shippedEmails(orderId)).toHaveLength(1)
  })

  it("排程會補上階段已更新、訂單卻還沒跟上的舊訂單，而且不寄信", async () => {
    const orderId = await placeOrder()
    const shipment = await shipmentOf(orderId)
    // 模擬 Migration20261224000000 改好階段之後的樣子
    await service().setCurrentStatus(shipment.id, { rtnCode: "2067" })
    await service().setSemanticStage(shipment.id, "picked_up")

    await recheckStaleLogisticsOrdersJob(getContainer())
    await waitUntilIdle(getContainer())

    expect(await fulfillmentStatus(orderId)).toBe("delivered")
    expect(await shippedEmails(orderId)).toHaveLength(0)
  })
})
