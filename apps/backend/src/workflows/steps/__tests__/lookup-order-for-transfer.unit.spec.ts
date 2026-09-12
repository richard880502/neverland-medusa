/**
 * 純資料層級的測試，鎖住 order_code 格式驗證的正規表達式跟台北日期時間窗
 * 的算法——不連資料庫，`lookupOrderForTransferStep` 實際查詢/比對的部分
 * 交給端對端驗證（見 PRODUCTION_MIGRATION_GUIDE.md 這次功能的驗證章節）。
 */

import {
  getTaipeiDayWindow,
  isValidOrderCodeFormat,
  normalizeOrderCode,
} from "../lookup-order-for-transfer"

describe("isValidOrderCodeFormat", () => {
  it("接受真實格式：NL + 8 碼日期 + 連字號 + 6 碼合法字母表字元", () => {
    expect(isValidOrderCodeFormat("NL20260815-X7K2P9")).toBe(true)
  })

  it("拒絕排除字元（0/O/1/I/L 不在 CODE_ALPHABET 裡）", () => {
    expect(isValidOrderCodeFormat("NL20260815-X7K2P0")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815-O7K2P9")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815-17K2P9")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815-I7K2P9")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815-L7K2P9")).toBe(false)
  })

  it("拒絕長度不對的隨機碼", () => {
    expect(isValidOrderCodeFormat("NL20260815-X7K2P")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815-X7K2P99")).toBe(false)
  })

  it("拒絕缺少 NL 前綴或連字號", () => {
    expect(isValidOrderCodeFormat("20260815-X7K2P9")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815X7K2P9")).toBe(false)
  })

  it("拒絕明顯不是這個格式的輸入（防止把任意字串丟進後面的查詢）", () => {
    expect(isValidOrderCodeFormat("")).toBe(false)
    expect(isValidOrderCodeFormat("../../etc/passwd")).toBe(false)
    expect(isValidOrderCodeFormat("NL20260815-X7K2P9 OR 1=1")).toBe(false)
  })
})

describe("normalizeOrderCode", () => {
  it("去掉畫面顯示用的開頭 # 字號（訂單記錄表格、訂單確認頁都這樣顯示）", () => {
    expect(normalizeOrderCode("#NL20260815-X7K2P9")).toBe("NL20260815-X7K2P9")
  })

  it("修剪前後空白、統一轉大寫，跟去 # 可以疊加", () => {
    expect(normalizeOrderCode("  #nl20260815-x7k2p9  ")).toBe(
      "NL20260815-X7K2P9"
    )
  })

  it("沒有 # 前綴時原樣處理（只做 trim/大寫）", () => {
    expect(normalizeOrderCode("nl20260815-x7k2p9")).toBe("NL20260815-X7K2P9")
  })

  it("只去開頭的 #，不影響字串中間或其他位置", () => {
    expect(normalizeOrderCode("#NL20260815-X7K2P9#")).toBe(
      "NL20260815-X7K2P9#"
    )
  })
})

describe("getTaipeiDayWindow", () => {
  it("把日期部分換算成台北時區當天的 UTC 起訖時間（台北比 UTC 快 8 小時）", () => {
    const window = getTaipeiDayWindow("NL20260815-X7K2P9")

    expect(window).not.toBeNull()
    expect(window?.gte.toISOString()).toBe("2026-08-14T16:00:00.000Z")
    expect(window?.lt.toISOString()).toBe("2026-08-15T16:00:00.000Z")
  })

  it("起訖時間剛好相差 24 小時", () => {
    const window = getTaipeiDayWindow("NL20260101-ABCDEF")

    expect(window).not.toBeNull()
    expect(window!.lt.getTime() - window!.gte.getTime()).toBe(
      24 * 60 * 60 * 1000
    )
  })

  it("格式不對時回傳 null，不丟出例外", () => {
    expect(getTaipeiDayWindow("not-a-code")).toBeNull()
    expect(getTaipeiDayWindow("")).toBeNull()
  })
})
