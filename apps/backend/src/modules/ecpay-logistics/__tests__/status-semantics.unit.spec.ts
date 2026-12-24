/**
 * 鎖住貨態代碼 → 階段的對照，以及「算不算往前」的判斷。對照的來源見
 * ../lib/status-table.ts 開頭。
 */

import { STAGE_BACKFILL } from "../migrations/Migration20261224000000"
import {
  describeLogisticsSemanticStage,
  describeLogisticsStatusCode,
  hasLeftSeller,
  isFinalStage,
  isSemanticStageAdvance,
  resolveLogisticsSemanticStage,
} from "../lib/status-semantics"
import { LOGISTICS_STATUS_TABLE } from "../lib/status-table"

describe("resolveLogisticsSemanticStage", () => {
  it("7-ELEVEN 交貨便：寄件、到店、取貨、退回", () => {
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2068")).toBe("shipped")
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2030")).toBe("shipped")
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2073")).toBe("arrived")
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2067")).toBe("picked_up")
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2074")).toBe(
      "delivery_failed"
    )
  })

  it("全家店到店：寄件、到店、取貨、退回", () => {
    expect(resolveLogisticsSemanticStage("FAMIC2C", "3032")).toBe("shipped")
    expect(resolveLogisticsSemanticStage("FAMIC2C", "3024")).toBe("shipped")
    expect(resolveLogisticsSemanticStage("FAMIC2C", "3018")).toBe("arrived")
    expect(resolveLogisticsSemanticStage("FAMIC2C", "3022")).toBe("picked_up")
    expect(resolveLogisticsSemanticStage("FAMIC2C", "3020")).toBe(
      "delivery_failed"
    )
  })

  it("2067 是已取貨，不是退回（2026-12-24 以前記反了）", () => {
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2067")).toBe("picked_up")
    expect(describeLogisticsStatusCode("UNIMARTC2C", "2067")).toBe(
      "買家已到店取貨"
    )
  })

  it("處理中、取消、異常這類代碼不改變階段", () => {
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "300")).toBeNull()
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "9999")).toBeNull()
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "2101")).toBeNull()
  })

  it("代碼要跟著物流子類型查：別家的代碼、不認得的子類型都不猜", () => {
    expect(resolveLogisticsSemanticStage("FAMIC2C", "2067")).toBeNull()
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "3022")).toBeNull()
    expect(resolveLogisticsSemanticStage("HILIFEC2C", "2067")).toBeNull()
    expect(resolveLogisticsSemanticStage(null, "2067")).toBeNull()
    expect(resolveLogisticsSemanticStage("UNIMARTC2C", "")).toBeNull()
  })
})

describe("describeLogisticsStatusCode", () => {
  it("回官方的貨態說明；查不到回 null", () => {
    expect(describeLogisticsStatusCode("UNIMARTC2C", "2073")).toBe(
      "包裹配達取件門市"
    )
    expect(describeLogisticsStatusCode("FAMIC2C", "3018")).toBe(
      "包裹配達取件門市"
    )
    expect(describeLogisticsStatusCode("UNIMARTC2C", "1")).toBeNull()
  })
})

describe("補正既有資料的 migration", () => {
  it("用的代碼和階段跟代碼表一致", () => {
    for (const { subType, stage, codes } of STAGE_BACKFILL) {
      const expected = Object.entries(LOGISTICS_STATUS_TABLE[subType])
        .filter(([, entry]) => entry.stage === stage)
        .map(([code]) => code)
        .sort()

      expect([...codes].sort()).toEqual(expected)
    }
  })
})

describe("isSemanticStageAdvance", () => {
  it("目前沒有階段時，任何新階段都算往前", () => {
    expect(isSemanticStageAdvance(null, "shipped")).toBe(true)
    expect(isSemanticStageAdvance(null, "arrived")).toBe(true)
    expect(isSemanticStageAdvance(null, "picked_up")).toBe(true)
  })

  it("照 shipped → arrived → picked_up 的順序往前", () => {
    expect(isSemanticStageAdvance("shipped", "arrived")).toBe(true)
    expect(isSemanticStageAdvance("arrived", "picked_up")).toBe(true)
  })

  it("晚到的舊通知不會讓階段倒退", () => {
    expect(isSemanticStageAdvance("arrived", "shipped")).toBe(false)
    expect(isSemanticStageAdvance("picked_up", "arrived")).toBe(false)
    expect(isSemanticStageAdvance("picked_up", "shipped")).toBe(false)
  })

  it("同一個階段重複收到，視為往前（寫回同樣的值）", () => {
    expect(isSemanticStageAdvance("arrived", "arrived")).toBe(true)
  })

  it("delivery_failed 永遠蓋過去；之後收到別的階段也接受", () => {
    expect(isSemanticStageAdvance("arrived", "delivery_failed")).toBe(true)
    expect(isSemanticStageAdvance("picked_up", "delivery_failed")).toBe(true)
    expect(isSemanticStageAdvance(null, "delivery_failed")).toBe(true)
    expect(isSemanticStageAdvance("delivery_failed", "arrived")).toBe(true)
  })
})

describe("hasLeftSeller／isFinalStage", () => {
  it("已寄出、已到店、已取貨算包裹已離開賣家", () => {
    expect(hasLeftSeller("shipped")).toBe(true)
    expect(hasLeftSeller("arrived")).toBe(true)
    expect(hasLeftSeller("picked_up")).toBe(true)
    expect(hasLeftSeller("delivery_failed")).toBe(false)
    expect(hasLeftSeller(null)).toBe(false)
  })

  it("已取貨和退回是終點", () => {
    expect(isFinalStage("picked_up")).toBe(true)
    expect(isFinalStage("delivery_failed")).toBe(true)
    expect(isFinalStage("shipped")).toBe(false)
    expect(isFinalStage("arrived")).toBe(false)
    expect(isFinalStage(null)).toBe(false)
  })
})

describe("describeLogisticsSemanticStage", () => {
  it("每個階段都有中文說明", () => {
    expect(describeLogisticsSemanticStage("shipped")).toBe("已寄出")
    expect(describeLogisticsSemanticStage("arrived")).toBe("已到店，可取貨")
    expect(describeLogisticsSemanticStage("picked_up")).toBe("已取件")
    expect(describeLogisticsSemanticStage("delivery_failed")).toBe(
      "逾期未取，已退回"
    )
  })

  it("null 回傳 null", () => {
    expect(describeLogisticsSemanticStage(null)).toBeNull()
  })
})
