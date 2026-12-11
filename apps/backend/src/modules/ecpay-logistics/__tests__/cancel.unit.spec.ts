import { checkCancelEligibility, isAlreadyCanceledMessage } from "../lib/cancel"

const unimart = {
  logistics_sub_type: "UNIMARTC2C",
  all_pay_logistics_id: "51730149",
  cvs_payment_no: "J5132412",
  cvs_validation_no: "6034",
  semantic_stage: null,
  canceled_at: null,
}

describe("checkCancelEligibility", () => {
  it("7-ELEVEN、還沒到店、還沒取消：可以取消", () => {
    expect(checkCancelEligibility(unimart)).toEqual({ ok: true })
  })

  it("已經取消過：不再取消", () => {
    const result = checkCancelEligibility({
      ...unimart,
      canceled_at: new Date("2026-12-11T08:00:00Z"),
    })

    expect(result.ok).toBe(false)
  })

  it("全家沒有取消 API", () => {
    const result = checkCancelEligibility({
      ...unimart,
      logistics_sub_type: "FAMIC2C",
      cvs_validation_no: null,
    })

    expect(result).toEqual({
      ok: false,
      reason: expect.stringContaining("綠界廠商後台"),
    })
  })

  it("缺驗證碼：無法取消", () => {
    const result = checkCancelEligibility({ ...unimart, cvs_validation_no: null })

    expect(result.ok).toBe(false)
  })

  it.each(["arrived", "picked_up", "delivery_failed"])(
    "已到店／已取件／已退回（%s）：不能取消",
    (stage) => {
      expect(checkCancelEligibility({ ...unimart, semantic_stage: stage }).ok).toBe(
        false
      )
    }
  )
})

describe("isAlreadyCanceledMessage", () => {
  it("認得綠界重複取消的訊息（測試站實測）", () => {
    expect(isAlreadyCanceledMessage("統一物流 - 取消訂單失敗(訂單已取消)")).toBe(true)
  })

  it("其他錯誤不算", () => {
    expect(isAlreadyCanceledMessage("無相關訂單可提供取消。")).toBe(false)
    expect(isAlreadyCanceledMessage(undefined)).toBe(false)
  })
})
