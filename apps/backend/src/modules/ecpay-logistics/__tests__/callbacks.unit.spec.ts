import { calcLogisticsCmv } from "../lib/checkmacvalue"
import { parseMapResult, parseStatusNotification } from "../lib/callbacks"
import {
  isDuplicateStatusNotification,
  shouldAdvanceCurrentStatus,
} from "../lib/status"

const HASH_KEY = "XBERn1YOvpM9nfZc"
const HASH_IV = "h1ONHk4P4yqbl5LK"

function signedNotification(
  overrides: Record<string, string> = {}
): Record<string, string> {
  const payload: Record<string, string> = {
    MerchantID: "2000933",
    MerchantTradeNo: "NLCABC123",
    RtnCode: "300",
    RtnMsg: "訂單建立成功",
    AllPayLogisticsID: "1234567890",
    LogisticsType: "CVS",
    LogisticsSubType: "UNIMARTC2C",
    GoodsAmount: "1200",
    UpdateStatusDate: "2026/08/15 10:00:00",
    CVSPaymentNo: "F123456789",
    CVSValidationNo: "1234",
    ...overrides,
  }

  payload.CheckMacValue = calcLogisticsCmv(payload, HASH_KEY, HASH_IV)
  return payload
}

describe("選店結果解析", () => {
  const now = new Date("2026-08-15T10:00:00.000Z")

  it("取出六個門市欄位，對應正式站的 RY_* 欄位", () => {
    const result = parseMapResult(
      {
        MerchantID: "2000933",
        MerchantTradeNo: "NLMABCDEFGH123456",
        LogisticsSubType: "UNIMARTC2C",
        CVSStoreID: "131386",
        CVSStoreName: "測試門市",
        CVSAddress: "台北市測試路 1 號",
        CVSTelephone: "",
        CVSOutSide: "0",
        ExtraData: "ABCDEFGH12345678",
      },
      now
    )

    expect(result.ok).toBe(true)
    expect(result.extraData).toBe("ABCDEFGH12345678")
    expect(result.selection).toEqual({
      logistics_sub_type: "UNIMARTC2C",
      store_id: "131386",
      store_name: "測試門市",
      address: "台北市測試路 1 號",
      // 7-ELEVEN 不回傳電話，必須容許空字串而不是當成錯誤
      telephone: "",
      out_side: "0",
      selected_at: now.toISOString(),
    })
  })

  it("沒有 ExtraData 就無法對回購物車，直接視為失敗", () => {
    const result = parseMapResult({ CVSStoreID: "131386" }, now)

    expect(result.ok).toBe(false)
    expect(result.reason).toContain("ExtraData")
  })

  it("沒有門市代碼視為失敗", () => {
    const result = parseMapResult({ ExtraData: "ABC" }, now)

    expect(result.ok).toBe(false)
    expect(result.reason).toContain("CVSStoreID")
  })
})

describe("物流狀態通知驗簽", () => {
  it("正確簽章的通知會通過並取出欄位", () => {
    const parsed = parseStatusNotification(signedNotification(), HASH_KEY, HASH_IV)

    expect(parsed.valid).toBe(true)
    expect(parsed.merchantTradeNo).toBe("NLCABC123")
    expect(parsed.allPayLogisticsId).toBe("1234567890")
    // 綠界以 form 送出，RtnCode 收到的是字串，不可用 === 300 比較
    expect(parsed.rtnCode).toBe("300")
    expect(parsed.updateStatusDate).toBe("2026/08/15 10:00:00")
  })

  it("竄改狀態碼後驗簽失敗（偽造「已取貨」擋得下來）", () => {
    const payload = signedNotification()
    const parsed = parseStatusNotification(
      { ...payload, RtnCode: "2067" },
      HASH_KEY,
      HASH_IV
    )

    expect(parsed.valid).toBe(false)
    expect(parsed.reason).toContain("CheckMacValue")
  })

  it("空的 body 驗簽失敗（沒掛 urlencoded() 時的典型症狀）", () => {
    const parsed = parseStatusNotification({}, HASH_KEY, HASH_IV)

    expect(parsed.valid).toBe(false)
  })

  it("簽章正確但沒有任何識別碼時仍視為無效", () => {
    const payload: Record<string, string> = { RtnCode: "300", RtnMsg: "測試" }
    payload.CheckMacValue = calcLogisticsCmv(payload, HASH_KEY, HASH_IV)

    const parsed = parseStatusNotification(payload, HASH_KEY, HASH_IV)

    expect(parsed.valid).toBe(false)
    expect(parsed.reason).toContain("無法對應物流單")
  })

  it("有帶預期的 MerchantID 且對得上時仍然通過", () => {
    const parsed = parseStatusNotification(
      signedNotification(),
      HASH_KEY,
      HASH_IV,
      "2000933"
    )

    expect(parsed.valid).toBe(true)
  })

  it("MerchantID 跟自己的商店代號對不上時視為無效（即使簽章正確）", () => {
    // 簽章要用「送出的 payload 本身」重算，不是竄改後才簽——這裡刻意模擬
    // 用別人商店的金鑰簽出一筆、但填自己 MerchantID 看不出來的情境比較
    // 難構造，改用最貼近真實風險的情況：官方文件要求即使簽章驗證通過，
    // 也要再核對 MerchantID 是不是自己的，這裡直接驗證這條規則本身生效。
    const parsed = parseStatusNotification(
      signedNotification({ MerchantID: "9999999" }),
      HASH_KEY,
      HASH_IV,
      "2000933"
    )

    expect(parsed.valid).toBe(false)
    expect(parsed.reason).toContain("MerchantID")
  })

  it("沒有傳入預期的 MerchantID 時，不做這項檢查（向下相容既有呼叫端）", () => {
    const parsed = parseStatusNotification(
      signedNotification({ MerchantID: "9999999" }),
      HASH_KEY,
      HASH_IV
    )

    expect(parsed.valid).toBe(true)
  })
})

describe("狀態通知的冪等與狀態推進", () => {
  const existing = [
    {
      all_pay_logistics_id: "1234567890",
      rtn_code: "300",
      update_status_date: "2026/08/15 10:00:00",
    },
  ]

  it("完全相同的通知視為重複（綠界沒收到 1|OK 會重送）", () => {
    expect(
      isDuplicateStatusNotification(existing, {
        all_pay_logistics_id: "1234567890",
        rtn_code: "300",
        update_status_date: "2026/08/15 10:00:00",
      })
    ).toBe(true)
  })

  it("同一個狀態碼但時間不同不算重複（7-11 二次進店會重發）", () => {
    expect(
      isDuplicateStatusNotification(existing, {
        all_pay_logistics_id: "1234567890",
        rtn_code: "300",
        update_status_date: "2026/08/16 09:00:00",
      })
    ).toBe(false)
  })

  it("不同狀態碼不算重複", () => {
    expect(
      isDuplicateStatusNotification(existing, {
        all_pay_logistics_id: "1234567890",
        rtn_code: "2030",
        update_status_date: "2026/08/15 10:00:00",
      })
    ).toBe(false)
  })

  it("還沒有任何狀態時一律推進", () => {
    expect(
      shouldAdvanceCurrentStatus(null, {
        rtn_code: "300",
        update_status_date: "2026/08/15 10:00:00",
      })
    ).toBe(true)
  })

  it("較新的通知會推進目前狀態", () => {
    expect(
      shouldAdvanceCurrentStatus(
        { current_rtn_code: "300", last_status_at: "2026/08/15 10:00:00" },
        { rtn_code: "2030", update_status_date: "2026/08/16 08:30:00" }
      )
    ).toBe(true)
  })

  it("較舊的通知只記錄、不覆蓋目前狀態（亂序送達時的保護）", () => {
    expect(
      shouldAdvanceCurrentStatus(
        { current_rtn_code: "2030", last_status_at: "2026/08/16 08:30:00" },
        { rtn_code: "300", update_status_date: "2026/08/15 10:00:00" }
      )
    ).toBe(false)
  })

  it("狀態碼看似回退但時間較新時仍要推進（二次進店是真實事件）", () => {
    expect(
      shouldAdvanceCurrentStatus(
        { current_rtn_code: "2063", last_status_at: "2026/08/16 08:30:00" },
        { rtn_code: "2030", update_status_date: "2026/08/17 09:00:00" }
      )
    ).toBe(true)
  })

  it("跨月與跨年的字串比較仍然等於時間比較", () => {
    expect(
      shouldAdvanceCurrentStatus(
        { current_rtn_code: "300", last_status_at: "2026/09/30 23:59:59" },
        { rtn_code: "2030", update_status_date: "2026/10/01 00:00:01" }
      )
    ).toBe(true)

    expect(
      shouldAdvanceCurrentStatus(
        { current_rtn_code: "300", last_status_at: "2026/12/31 23:59:59" },
        { rtn_code: "2030", update_status_date: "2027/01/01 00:00:01" }
      )
    ).toBe(true)
  })
})
