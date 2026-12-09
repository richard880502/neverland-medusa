/**
 * 「訂單物流上下文」轉成建單輸入的純邏輯測試。
 *
 * 守的事故：付款完成後自動建物流單（api/ecpay/callback/route.ts 的
 * maybeCreateEcpayLogisticsOrder）如果誤判「這是超商取貨訂單」而其實不是，
 * 或是帶著格式錯誤的資料去打綠界 API，會建出一張沒人取得到貨或內容錯誤的
 * 物流單，而且沒有取消 API（見 create-logistics-order.ts 的說明）。
 */

import { resolveLogisticsOrderInput } from "../lib/resolve-order-input"
import type { LogisticsOrderContext } from "../lib/resolve-order-input"

const validStoreSelection = {
  logistics_sub_type: "UNIMARTC2C",
  store_id: "131132",
  store_name: "門市測試店",
  address: "台北市中正區測試路1號",
  telephone: "",
  out_side: "0",
  selected_at: "2026-08-19T00:00:00.000Z",
}

const baseContext: LogisticsOrderContext = {
  storeSelection: validStoreSelection,
  email: "richard@example.com",
  total: 460,
  shippingAddress: {
    firstName: "測試",
    lastName: "陳",
    phone: "0912345678",
  },
}

describe("resolveLogisticsOrderInput", () => {
  it("郵局宅配訂單（沒有選店資料）回傳 not_applicable，不是錯誤", () => {
    const result = resolveLogisticsOrderInput({
      ...baseContext,
      storeSelection: null,
    })

    expect(result.status).toBe("not_applicable")
  })

  it("正常的超商取貨訂單組出正確的建單輸入", () => {
    const result = resolveLogisticsOrderInput(baseContext)

    expect(result.status).toBe("ok")
    if (result.status !== "ok") return

    expect(result.input).toEqual({
      logisticsSubType: "UNIMARTC2C",
      goodsAmount: 460,
      goodsName: "Neverland 訂單",
      receiverName: "陳測試",
      receiverCellPhone: "0912345678",
      receiverEmail: "richard@example.com",
      receiverStoreId: "131132",
      receiverStoreName: "門市測試店",
    })
  })

  it("logistics_sub_type 不是有效的 C2C 子類型時回傳 invalid", () => {
    const result = resolveLogisticsOrderInput({
      ...baseContext,
      storeSelection: {
        ...validStoreSelection,
        logistics_sub_type: "SOMETHING_ELSE",
      },
    })

    expect(result.status).toBe("invalid")
    if (result.status !== "invalid") return
    expect(result.reason).toContain("SOMETHING_ELSE")
  })

  it("訂單金額為 0 或負數時回傳 invalid（低於 GOODS_AMOUNT_MIN）", () => {
    const result = resolveLogisticsOrderInput({ ...baseContext, total: 0 })

    expect(result.status).toBe("invalid")
    if (result.status !== "invalid") return
    expect(result.reason).toContain("超出超商取貨上限")
  })

  it("訂單金額超過 20000 時回傳 invalid（高於 GOODS_AMOUNT_MAX）", () => {
    const result = resolveLogisticsOrderInput({ ...baseContext, total: 20001 })

    expect(result.status).toBe("invalid")
    if (result.status !== "invalid") return
    expect(result.reason).toContain("20001")
  })

  it("訂單金額剛好等於上下限時是合法的", () => {
    expect(resolveLogisticsOrderInput({ ...baseContext, total: 1 }).status).toBe(
      "ok"
    )
    expect(
      resolveLogisticsOrderInput({ ...baseContext, total: 20000 }).status
    ).toBe("ok")
  })

  it("缺收件人姓名時回傳 invalid", () => {
    const result = resolveLogisticsOrderInput({
      ...baseContext,
      shippingAddress: { firstName: null, lastName: null, phone: "0912345678" },
    })

    expect(result.status).toBe("invalid")
    if (result.status !== "invalid") return
    expect(result.reason).toContain("收件人姓名或電話")
  })

  it("缺收件人電話時回傳 invalid", () => {
    const result = resolveLogisticsOrderInput({
      ...baseContext,
      shippingAddress: { firstName: "測試", lastName: "陳", phone: null },
    })

    expect(result.status).toBe("invalid")
    if (result.status !== "invalid") return
    expect(result.reason).toContain("收件人姓名或電話")
  })

  it("shippingAddress 整個是 null 時回傳 invalid，不會噴例外", () => {
    const result = resolveLogisticsOrderInput({
      ...baseContext,
      shippingAddress: null,
    })

    expect(result.status).toBe("invalid")
  })

  it("只有 lastName 沒有 firstName 時仍能組出收件人姓名", () => {
    const result = resolveLogisticsOrderInput({
      ...baseContext,
      shippingAddress: { firstName: null, lastName: "陳小明", phone: "0912345678" },
    })

    expect(result.status).toBe("ok")
    if (result.status !== "ok") return
    expect(result.input.receiverName).toBe("陳小明")
  })

  it("email 缺漏時 receiverEmail 是 undefined，不會塞入 null", () => {
    const result = resolveLogisticsOrderInput({ ...baseContext, email: null })

    expect(result.status).toBe("ok")
    if (result.status !== "ok") return
    expect(result.input.receiverEmail).toBeUndefined()
  })

  it("total 缺漏（null）時當成 0 處理，回傳 invalid 而不是噴例外", () => {
    const result = resolveLogisticsOrderInput({ ...baseContext, total: null })

    expect(result.status).toBe("invalid")
  })

  describe("shippingSubType（訂單實際的運送方式）", () => {
    it("運送方式不是超商（null）時，即使殘留選店資料也回 not_applicable", () => {
      expect(
        resolveLogisticsOrderInput({ ...baseContext, shippingSubType: null })
          .status
      ).toBe("not_applicable")
    })

    it("運送方式是超商但沒有選店資料時回 invalid（需人工處理，不是靜默略過）", () => {
      expect(
        resolveLogisticsOrderInput({
          ...baseContext,
          storeSelection: null,
          shippingSubType: "UNIMARTC2C",
        }).status
      ).toBe("invalid")
    })

    it("門市超商類型與運送方式不一致時回 invalid", () => {
      expect(
        resolveLogisticsOrderInput({
          ...baseContext,
          shippingSubType: "FAMIC2C",
        }).status
      ).toBe("invalid")
    })

    it("類型一致時正常建單", () => {
      expect(
        resolveLogisticsOrderInput({
          ...baseContext,
          shippingSubType: "UNIMARTC2C",
        }).status
      ).toBe("ok")
    })
  })
})
