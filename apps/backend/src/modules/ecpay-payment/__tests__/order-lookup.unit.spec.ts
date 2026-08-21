/**
 * MerchantTradeNo -> 訂單反查的純邏輯測試。
 *
 * 守的事故：客人從綠界 OrderResultURL 落地時，瀏覽器手上只有
 * MerchantTradeNo，得反查回 Medusa 訂單才能顯示確認頁（見
 * workflows/ecpay/get-order-by-merchant-trade-no.ts 的完整說明）。
 * 這裡只測純函式，不連資料庫。
 */

import {
  buildOrderSummaryView,
  findSessionByMerchantTradeNo,
  getFailureReason,
  isFailedSession,
  isValidMerchantTradeNo,
  type MerchantTradeNoLookupSession,
} from "../lib/order-lookup"

describe("isValidMerchantTradeNo", () => {
  it("接受綠界 MerchantTradeNo 的正常格式（英數字，最長 20 碼）", () => {
    expect(isValidMerchantTradeNo("NLMSUDNF78AWL309")).toBe(true)
    expect(isValidMerchantTradeNo("A")).toBe(true)
    expect(isValidMerchantTradeNo("12345678901234567890")).toBe(true) // 剛好 20 碼
  })

  it("拒絕空字串", () => {
    expect(isValidMerchantTradeNo("")).toBe(false)
  })

  it("拒絕超過 20 碼", () => {
    expect(isValidMerchantTradeNo("123456789012345678901")).toBe(false) // 21 碼
  })

  it("拒絕含符號／空白的怪異格式", () => {
    expect(isValidMerchantTradeNo("NL-TEST-0001")).toBe(false)
    expect(isValidMerchantTradeNo("NL TEST0001")).toBe(false)
    expect(isValidMerchantTradeNo("'; DROP TABLE orders;--")).toBe(false)
  })

  it("拒絕非字串輸入", () => {
    expect(isValidMerchantTradeNo(undefined)).toBe(false)
    expect(isValidMerchantTradeNo(null)).toBe(false)
    expect(isValidMerchantTradeNo(12345)).toBe(false)
    expect(isValidMerchantTradeNo(["NL0001"])).toBe(false)
  })
})

describe("findSessionByMerchantTradeNo", () => {
  const sessions: MerchantTradeNoLookupSession[] = [
    {
      id: "payses_1",
      payment_collection_id: "paycol_1",
      data: { merchantTradeNo: "NLAAA00001", amount: 100 },
    },
    {
      id: "payses_2",
      payment_collection_id: "paycol_2",
      data: { merchantTradeNo: "NLBBB00002", amount: 200 },
    },
  ]

  it("找到 data.merchantTradeNo 相符的 session", () => {
    const found = findSessionByMerchantTradeNo(sessions, "NLBBB00002")

    expect(found?.id).toBe("payses_2")
    expect(found?.payment_collection_id).toBe("paycol_2")
  })

  it("找不到就回傳 undefined，而不是丟例外", () => {
    const found = findSessionByMerchantTradeNo(sessions, "NLNOTEXIST")

    expect(found).toBeUndefined()
  })

  it("空的候選清單也回傳 undefined", () => {
    expect(findSessionByMerchantTradeNo([], "NLAAA00001")).toBeUndefined()
  })

  it("session 沒有 data 或 data 是 null 時不會噴例外", () => {
    const withMissingData: MerchantTradeNoLookupSession[] = [
      { id: "payses_3", payment_collection_id: null, data: null },
      { id: "payses_4", payment_collection_id: null },
    ]

    expect(
      findSessionByMerchantTradeNo(withMissingData, "NLAAA00001")
    ).toBeUndefined()
  })

  it("只比對 merchantTradeNo（camelCase），不會誤配到 ecpay_merchant_trade_no", () => {
    // ecpay_merchant_trade_no 是回呼處理完之後才補寫的欄位（見
    // lib/payment-session-data.ts），跟建立 session 當下就寫入的
    // merchantTradeNo 是兩個獨立欄位，不應該互相誤配。
    const withLegacyField: MerchantTradeNoLookupSession[] = [
      {
        id: "payses_5",
        payment_collection_id: "paycol_5",
        data: { ecpay_merchant_trade_no: "NLCCC00003" },
      },
    ]

    expect(
      findSessionByMerchantTradeNo(withLegacyField, "NLCCC00003")
    ).toBeUndefined()
  })
})

describe("isFailedSession", () => {
  it("data.failed 為 true 時判定為失敗", () => {
    const session: MerchantTradeNoLookupSession = {
      id: "payses_1",
      payment_collection_id: "paycol_1",
      data: { merchantTradeNo: "NLAAA00001", paid: false, failed: true },
    }

    expect(isFailedSession(session)).toBe(true)
  })

  it("data.failed 為 false（付款成功)時不算失敗", () => {
    const session: MerchantTradeNoLookupSession = {
      id: "payses_1",
      payment_collection_id: "paycol_1",
      data: { merchantTradeNo: "NLAAA00001", paid: true, failed: false },
    }

    expect(isFailedSession(session)).toBe(false)
  })

  it("回呼還沒處理完（沒有 failed 欄位)不算失敗，才會落到 pending 分支", () => {
    const session: MerchantTradeNoLookupSession = {
      id: "payses_1",
      payment_collection_id: "paycol_1",
      data: { merchantTradeNo: "NLAAA00001" },
    }

    expect(isFailedSession(session)).toBe(false)
  })

  it("session 是 undefined 時不會噴例外", () => {
    expect(isFailedSession(undefined)).toBe(false)
  })
})

describe("getFailureReason", () => {
  it("有 ecpay_rtn_msg 時帶出綠界原本的錯誤訊息", () => {
    const session: MerchantTradeNoLookupSession = {
      id: "payses_1",
      payment_collection_id: "paycol_1",
      data: { failed: true, ecpay_rtn_msg: "授權失敗" },
    }

    expect(getFailureReason(session)).toBe("付款失敗：授權失敗")
  })

  it("沒有 ecpay_rtn_msg 時退回通用文字，不會顯示 undefined", () => {
    const session: MerchantTradeNoLookupSession = {
      id: "payses_1",
      payment_collection_id: "paycol_1",
      data: { failed: true },
    }

    expect(getFailureReason(session)).toBe(
      "付款失敗，請重新嘗試結帳或改用其他付款方式。"
    )
  })

  it("session 是 undefined 時也回傳通用文字，不會噴例外", () => {
    expect(getFailureReason(undefined)).toBe(
      "付款失敗，請重新嘗試結帳或改用其他付款方式。"
    )
  })
})

describe("buildOrderSummaryView", () => {
  it("轉出白名單欄位，數字型別正確轉型", () => {
    const view = buildOrderSummaryView({
      id: "order_01M02QSM7GR3HDPT12AF2XZJ1W",
      display_id: 1042,
      status: "completed",
      email: "richard@example.com",
      currency_code: "twd",
      total: "1280",
      created_at: "2026-08-15T06:30:00.000Z",
      items: [
        {
          product_title: "帆布托特包",
          variant_title: "黑色",
          quantity: "2",
          unit_price: "640",
        },
      ],
    })

    expect(view).toEqual({
      order_id: "order_01M02QSM7GR3HDPT12AF2XZJ1W",
      display_id: 1042,
      order_code: "1042",
      status: "completed",
      email: "richard@example.com",
      currency_code: "twd",
      total: 1280,
      created_at: "2026-08-15T06:30:00.000Z",
      items: [
        {
          product_title: "帆布托特包",
          variant_title: "黑色",
          quantity: 2,
          unit_price: 640,
        },
      ],
      payment_status: "not_paid",
      payment_method: null,
      is_async: false,
      payment_info: null,
    })
  })

  it("帶 session 時附上付款方式、是否非同步、繳費資訊，付款狀態算成 awaiting（不是照抄 order 欄位）", () => {
    // 這裡故意**不**在 order 上放 payment_status（真實的 query.graph() 查
    // entity: "order" 也拿不到這個計算欄位，見 resolveOrderPaymentStatus()
    // 的說明），確認 payment_status 完全是從 session 的 data 算出來的。
    const view = buildOrderSummaryView(
      {
        id: "order_1",
        display_id: 1,
        status: "pending",
        currency_code: "twd",
        total: 380,
        created_at: "2026-08-15T00:00:00.000Z",
        items: [],
      },
      {
        id: "payses_1",
        payment_collection_id: "paycol_1",
        data: {
          payment_method: "ATM",
          is_async: true,
          ecpay_payment_info: {
            method: "ATM",
            bank_code: "812",
            v_account: "9103522850",
            expire_date: "2026/08/22",
          },
        },
      }
    )

    expect(view.payment_status).toBe("awaiting")
    expect(view.payment_method).toBe("ATM")
    expect(view.is_async).toBe(true)
    expect(view.payment_info).toEqual({
      method: "ATM",
      bank_code: "812",
      v_account: "9103522850",
      expire_date: "2026/08/22",
    })
  })

  it("session 的 data.paid 為 true 時，付款狀態算成 authorized，不是 awaiting", () => {
    // 這是這次在 staging 用真的 ATM 結帳測出來的地雷：舊版直接讀
    // order.payment_status（query.graph() 對這個計算欄位一律回傳
    // undefined，退回 "not_paid"），真正付款完成後前台會一直卡在
    // 「待付款」畫面。改成從 session 算之後，已付款要能正確跳出 awaiting。
    const view = buildOrderSummaryView(
      {
        id: "order_1",
        display_id: 1,
        status: "completed",
        currency_code: "twd",
        total: 380,
        created_at: "2026-08-15T00:00:00.000Z",
        items: [],
      },
      {
        id: "payses_1",
        payment_collection_id: "paycol_1",
        data: {
          payment_method: "ATM",
          is_async: true,
          paid: true,
          ecpay_payment_info: {
            method: "ATM",
            bank_code: "812",
            v_account: "9103522850",
            expire_date: "2026/08/22",
          },
        },
      }
    )

    expect(view.payment_status).toBe("authorized")
  })

  it("display_id 是字串時（bigint 欄位常見情況）也正確轉成數字", () => {
    // 直接對 entity: "order" 查詢時，display_id 的 DTO 型別是 String
    // （底層是 bigint autoincrement，node-pg 預設用字串回傳避免精度遺失），
    // 跟 total／quantity／unit_price 可能是字串是同一個原因。
    const view = buildOrderSummaryView({
      id: "order_1",
      display_id: "1042",
      status: "completed",
      currency_code: "twd",
      total: "1280",
      created_at: "2026-08-15T06:30:00.000Z",
      items: [],
    })

    expect(view.display_id).toBe(1042)
    expect(typeof view.display_id).toBe("number")
  })

  it("有 metadata.order_code 時優先使用，不使用 display_id 的 fallback", () => {
    const view = buildOrderSummaryView({
      id: "order_1",
      display_id: 1042,
      status: "completed",
      currency_code: "twd",
      total: 100,
      created_at: "2026-08-15T00:00:00.000Z",
      items: [],
      metadata: { order_code: "NL20260815-X7K2P9" },
    })

    expect(view.order_code).toBe("NL20260815-X7K2P9")
  })

  it("email 缺漏時回傳 null，而不是 undefined 外洩到回應裡", () => {
    const view = buildOrderSummaryView({
      id: "order_1",
      display_id: 1,
      status: "pending",
      currency_code: "twd",
      total: 100,
      created_at: new Date("2026-08-15T00:00:00.000Z"),
      items: [],
    })

    expect(view.email).toBeNull()
    expect(view.created_at).toBe("2026-08-15T00:00:00.000Z")
  })

  it("items 缺漏或為 null 時回傳空陣列，不會噴例外", () => {
    const view = buildOrderSummaryView({
      id: "order_1",
      display_id: 1,
      status: "pending",
      currency_code: "twd",
      total: 0,
      created_at: "2026-08-15T00:00:00.000Z",
      items: null,
    })

    expect(view.items).toEqual([])
  })

  it("不會洩漏白名單以外的欄位（例如把整包 order 塞進去也只會取用到的欄位）", () => {
    // 用 unknown 中介，模擬 query.graph 實際上會回傳比 RawOrderForSummary
    // 更完整的一包 order（含地址、metadata 等），確認 buildOrderSummaryView
    // 不會把白名單以外的欄位一起帶出去。
    const orderWithExtraFields: unknown = {
      id: "order_1",
      display_id: 1,
      status: "pending",
      currency_code: "twd",
      total: 100,
      created_at: "2026-08-15T00:00:00.000Z",
      items: [],
      shipping_address: { address_1: "台北市信義區..." },
      metadata: { internal_note: "VIP 客戶" },
    }

    const view = buildOrderSummaryView(
      orderWithExtraFields as Parameters<typeof buildOrderSummaryView>[0]
    )

    expect(Object.keys(view).sort()).toEqual(
      [
        "created_at",
        "currency_code",
        "display_id",
        "order_code",
        "email",
        "is_async",
        "items",
        "order_id",
        "payment_info",
        "payment_method",
        "payment_status",
        "status",
        "total",
      ].sort()
    )
  })
})
