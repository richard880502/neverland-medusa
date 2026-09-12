/**
 * 純函式測試，鎖住物流狀態碼 → 語意狀態的對照表跟「算不算往前推進」的
 * 判斷邏輯——見 ../lib/status-semantics.ts 開頭記錄的已知風險（ECPay 官方
 * AI Skill 兩份文件對同一個代碼互相矛盾）。
 */

import {
  describeLogisticsSemanticStage,
  isSemanticStageAdvance,
  resolveLogisticsSemanticStage,
} from "../lib/status-semantics"

describe("resolveLogisticsSemanticStage", () => {
  it("7-ELEVEN／全家／萊爾富的「已到店」代碼都解讀成 arrived", () => {
    expect(resolveLogisticsSemanticStage("2030")).toBe("arrived")
    expect(resolveLogisticsSemanticStage("3022")).toBe("arrived")
    expect(resolveLogisticsSemanticStage("3122")).toBe("arrived")
  })

  it("三家超商的「已取件」代碼都解讀成 picked_up", () => {
    expect(resolveLogisticsSemanticStage("2063")).toBe("picked_up")
    expect(resolveLogisticsSemanticStage("3024")).toBe("picked_up")
    expect(resolveLogisticsSemanticStage("3124")).toBe("picked_up")
  })

  it("逾期退回代碼解讀成 delivery_failed", () => {
    expect(resolveLogisticsSemanticStage("2067")).toBe("delivery_failed")
    expect(resolveLogisticsSemanticStage("3032")).toBe("delivery_failed")
  })

  it("不在對照表裡的代碼回傳 null，不猜測", () => {
    expect(resolveLogisticsSemanticStage("300")).toBeNull()
    expect(resolveLogisticsSemanticStage("9999")).toBeNull()
    expect(resolveLogisticsSemanticStage("")).toBeNull()
  })
})

describe("isSemanticStageAdvance", () => {
  it("目前沒有任何語意狀態時，任何新狀態都算推進", () => {
    expect(isSemanticStageAdvance(null, "arrived")).toBe(true)
    expect(isSemanticStageAdvance(null, "picked_up")).toBe(true)
  })

  it("arrived 之後收到 picked_up 算推進", () => {
    expect(isSemanticStageAdvance("arrived", "picked_up")).toBe(true)
  })

  it("picked_up 之後又收到較舊的 arrived 不算推進", () => {
    expect(isSemanticStageAdvance("picked_up", "arrived")).toBe(false)
  })

  it("同一個狀態重複收到，視為推進（允許覆寫成同樣的值，等於沒變化）", () => {
    expect(isSemanticStageAdvance("arrived", "arrived")).toBe(true)
  })

  it("delivery_failed 永遠算推進，不管目前在哪個階段", () => {
    expect(isSemanticStageAdvance("arrived", "delivery_failed")).toBe(true)
    expect(isSemanticStageAdvance("picked_up", "delivery_failed")).toBe(true)
    expect(isSemanticStageAdvance(null, "delivery_failed")).toBe(true)
  })

  it("目前已經是 delivery_failed，之後收到 arrived／picked_up 一樣算推進", () => {
    expect(isSemanticStageAdvance("delivery_failed", "arrived")).toBe(true)
    expect(isSemanticStageAdvance("delivery_failed", "picked_up")).toBe(true)
  })
})

describe("describeLogisticsSemanticStage", () => {
  it("三種語意狀態都有對應的中文說明", () => {
    expect(describeLogisticsSemanticStage("arrived")).toBe("已到店（已出貨）")
    expect(describeLogisticsSemanticStage("picked_up")).toBe("已取件")
    expect(describeLogisticsSemanticStage("delivery_failed")).toBe(
      "逾期未取，已退回"
    )
  })

  it("null 回傳 null，讓呼叫端知道沒有可顯示的物流狀態", () => {
    expect(describeLogisticsSemanticStage(null)).toBeNull()
  })
})
