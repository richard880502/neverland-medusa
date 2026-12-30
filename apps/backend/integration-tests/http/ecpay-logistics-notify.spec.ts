import { ECPAY_LOGISTICS } from "../../src/modules/ecpay-logistics"
import type EcpayLogisticsModuleService from "../../src/modules/ecpay-logistics/service"
import { calculateCheckMacValue } from "../../src/modules/ecpay-payment/lib/checkmacvalue"
import { TEST_ENV } from "../helpers/env"
import { httpSuite, waitFor, waitUntilIdle } from "../helpers/store"

const TRADE_NO = "LTEST0001"

httpSuite(({ api, getContainer }) => {
  const service = () =>
    getContainer().resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  beforeEach(async () => {
    await service().recordCreatedOrder({
      merchantTradeNo: TRADE_NO,
      logisticsType: "CVS",
      logisticsSubType: "UNIMARTC2C",
      receiverStoreId: "131386",
      goodsAmount: 560,
      allPayLogisticsId: "1234567",
      rtnCode: "300",
      rtnMsg: "訂單處理中",
      updateStatusDate: "2026/12/15 10:00:00",
    })
  })

  const payload = (overrides: Record<string, string> = {}) => ({
    MerchantID: "2000933",
    MerchantTradeNo: TRADE_NO,
    AllPayLogisticsID: "1234567",
    LogisticsType: "CVS",
    LogisticsSubType: "UNIMARTC2C",
    RtnCode: "2067",
    RtnMsg: "消費者成功取件",
    UpdateStatusDate: "2026/12/16 10:00:00",
    ...overrides,
  })

  const signed = (
    params: Record<string, string>,
    key = TEST_ENV.ECPAY_LOGISTICS_HASH_KEY,
    iv = TEST_ENV.ECPAY_LOGISTICS_HASH_IV
  ) => ({
    ...params,
    CheckMacValue: calculateCheckMacValue(params, key, iv, "MD5"),
  })

  // 回應一律是 1|OK，真假要看貨態有沒有被改
  const statusAfter = async (params: Record<string, string>) => {
    const response = await api.post(
      "/ecpay/logistics/notify",
      new URLSearchParams(params).toString(),
      { headers: { "content-type": "application/x-www-form-urlencoded" } }
    )
    expect(response.data).toBe("1|OK")
    await waitUntilIdle(getContainer())

    return (await service().findOrderByTradeNo(TRADE_NO))?.current_rtn_code
  }

  it("正確的通知會更新貨態", async () => {
    expect(await statusAfter(signed(payload()))).toBe("2067")
  })

  it("偽造簽章不會改貨態", async () => {
    expect(
      await statusAfter({ ...payload(), CheckMacValue: "A".repeat(32) })
    ).toBe("300")
  })

  it("沒有簽章不會改貨態", async () => {
    expect(await statusAfter(payload())).toBe("300")
  })

  it("簽完再竄改狀態不會改貨態", async () => {
    const params = { ...signed(payload()), RtnCode: "2074" }
    expect(await statusAfter(params)).toBe("300")
  })

  it("用金流的金鑰簽不會改貨態", async () => {
    const params = signed(
      payload(),
      TEST_ENV.ECPAY_HASH_KEY,
      TEST_ENV.ECPAY_HASH_IV
    )
    expect(await statusAfter(params)).toBe("300")
  })

  it("別家商店的通知不會改貨態", async () => {
    const params = signed(payload({ MerchantID: "9999999" }))
    expect(await statusAfter(params)).toBe("300")
  })

  it("通知比物流單早到，等物流單存好後一樣會更新貨態", async () => {
    const early = "LTEST0002"
    const params = signed(
      payload({ MerchantTradeNo: early, AllPayLogisticsID: "7654321" })
    )

    // 不等回應處理完：通知送出後才把物流單寫進資料庫
    const posted = api.post(
      "/ecpay/logistics/notify",
      new URLSearchParams(params).toString(),
      { headers: { "content-type": "application/x-www-form-urlencoded" } }
    )
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(await service().findOrderByTradeNo(early)).toBeNull()

    await service().recordCreatedOrder({
      merchantTradeNo: early,
      logisticsType: "CVS",
      logisticsSubType: "UNIMARTC2C",
      receiverStoreId: "131386",
      goodsAmount: 560,
      allPayLogisticsId: "7654321",
      rtnCode: "300",
      rtnMsg: "訂單處理中",
      updateStatusDate: "2026/12/15 10:00:00",
    })

    expect((await posted).data).toBe("1|OK")

    const order = await waitFor(
      () => service().findOrderByTradeNo(early),
      (row) => row?.current_rtn_code === "2067"
    )
    expect(order?.current_rtn_code).toBe("2067")
  })

  it("晚到的舊通知不會把貨態倒退", async () => {
    expect(await statusAfter(signed(payload()))).toBe("2067")
    const older = payload({
      RtnCode: "2030",
      RtnMsg: "商品已送達物流中心",
      UpdateStatusDate: "2026/12/15 18:00:00",
    })
    expect(await statusAfter(signed(older))).toBe("2067")
  })
})
