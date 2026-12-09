import CodPaymentProviderService from "../service"
import { evaluateCodEligibility } from "../lib/cod-rules"
import { decideCodLogistics } from "../lib/decide-cod-logistics"

const selection = {
  logistics_sub_type: "UNIMARTC2C",
  store_id: "131386",
  store_name: "測試店",
  address: "",
  telephone: "",
  out_side: "0",
  selected_at: "2026-12-09T00:00:00Z",
}

const baseContext = {
  alreadyCreatedId: null,
  storeSelection: selection,
  email: "a@b.com",
  total: 1280,
  shippingAddress: { firstName: "明", lastName: "王", phone: "0912345678" },
}

describe("cod provider", () => {
  const provider = new CodPaymentProviderService({}, {})

  it("authorizes immediately without external calls", async () => {
    const out = await provider.authorizePayment({ data: {} } as never)
    expect(out.status).toBe("authorized")
  })

  it("capture stamps captured_at and status reflects it", async () => {
    const cap = await provider.capturePayment({ data: {} } as never)
    expect((cap.data as Record<string, unknown>).captured_at).toBeTruthy()
    const status = await provider.getPaymentStatus({ data: cap.data } as never)
    expect(status.status).toBe("captured")
  })
})

describe("evaluateCodEligibility", () => {
  const ok = {
    shippingOptionSubTypes: ["UNIMARTC2C"],
    storeSelection: selection,
    total: 1280,
  }

  it("accepts 7-11 with store selected", () => {
    expect(evaluateCodEligibility(ok)).toEqual({ ok: true })
  })

  it("accepts FamilyMart", () => {
    expect(
      evaluateCodEligibility({
        ...ok,
        shippingOptionSubTypes: ["FAMIC2C"],
        storeSelection: { ...selection, logistics_sub_type: "FAMIC2C" },
      }).ok
    ).toBe(true)
  })

  it("refuses non-CVS shipping option", () => {
    expect(
      evaluateCodEligibility({ ...ok, shippingOptionSubTypes: [undefined] }).ok
    ).toBe(false)
    expect(evaluateCodEligibility({ ...ok, shippingOptionSubTypes: [] }).ok).toBe(
      false
    )
  })

  it("refuses HiLife / OK", () => {
    expect(
      evaluateCodEligibility({ ...ok, shippingOptionSubTypes: ["HILIFEC2C"] }).ok
    ).toBe(false)
  })

  it("refuses without a store or on type mismatch", () => {
    expect(evaluateCodEligibility({ ...ok, storeSelection: null }).ok).toBe(false)
    expect(
      evaluateCodEligibility({
        ...ok,
        storeSelection: { ...selection, logistics_sub_type: "FAMIC2C" },
      }).ok
    ).toBe(false)
  })

  it("refuses amounts outside 1~20000", () => {
    expect(evaluateCodEligibility({ ...ok, total: 20001 }).ok).toBe(false)
    expect(evaluateCodEligibility({ ...ok, total: 0 }).ok).toBe(false)
    expect(evaluateCodEligibility({ ...ok, total: 20000 }).ok).toBe(true)
  })
})

describe("decideCodLogistics", () => {
  it("skips non-COD orders (prepaid path owns them)", () => {
    expect(decideCodLogistics({ isCod: false, context: null })).toEqual({
      action: "skip",
      reason: "not_cod",
    })
  })

  it("skips when logistics already created (idempotent)", () => {
    expect(
      decideCodLogistics({
        isCod: true,
        context: { ...baseContext, alreadyCreatedId: "x" },
      })
    ).toEqual({ action: "skip", reason: "already_created" })
  })

  it("creates a collection order with integer total", () => {
    const d = decideCodLogistics({
      isCod: true,
      context: { ...baseContext, total: 1280.4 },
    })
    expect(d.action).toBe("create")
    if (d.action === "create") {
      expect(d.input.isCollection).toBe(true)
      expect(d.input.collectionAmount).toBe(1280)
      expect(d.input.goodsAmount).toBe(1280)
      expect(d.input.receiverStoreId).toBe("131386")
    }
  })

  it("errors (never creates) when the order ships home or the store type differs", () => {
    expect(
      decideCodLogistics({
        isCod: true,
        context: { ...baseContext, shippingSubType: null },
      }).action
    ).toBe("error")
    expect(
      decideCodLogistics({
        isCod: true,
        context: { ...baseContext, shippingSubType: "FAMIC2C" },
      }).action
    ).toBe("error")
  })

  it("errors when store selection is missing or amount too large", () => {
    expect(
      decideCodLogistics({
        isCod: true,
        context: { ...baseContext, storeSelection: null },
      }).action
    ).toBe("error")
    expect(
      decideCodLogistics({
        isCod: true,
        context: { ...baseContext, total: 30000 },
      }).action
    ).toBe("error")
  })
})
