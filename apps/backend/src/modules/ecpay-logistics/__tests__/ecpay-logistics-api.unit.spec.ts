import { calcLogisticsCmv, verifyLogisticsCmv } from "../lib/checkmacvalue"
import {
  buildAutoSubmitFormHtml,
  buildCancelOrderParams,
  buildCreateOrderParams,
  buildMapParams,
  buildQueryParams,
  cancelEndpoint,
  createEndpoint,
  formatLogisticsTradeDate,
  mapEndpoint,
  parseCancelOrderResponse,
  parseCreateOrderResponse,
  parseQueryLogisticsResponse,
  queryEndpoint,
  requestCancelLogisticsOrder,
  requestCreateLogisticsOrder,
  requestQueryLogisticsTradeInfo,
} from "../lib/ecpay-logistics-api"
import type {
  CreateOrderCredentials,
  MapCredentials,
  QueryOrderCredentials,
} from "../lib/ecpay-logistics-api"
import { sanitizeGoodsName, sanitizePersonName } from "../lib/sanitize"

const HASH_KEY = "XBERn1YOvpM9nfZc"
const HASH_IV = "h1ONHk4P4yqbl5LK"

const mapCredentials: MapCredentials = {
  merchantId: "2000933",
  hashKey: HASH_KEY,
  hashIv: HASH_IV,
  environment: "stage",
  mapReplyUrl: "https://example.com/ecpay/logistics/map-result",
}

const createCredentials: CreateOrderCredentials = {
  merchantId: "2000933",
  hashKey: HASH_KEY,
  hashIv: HASH_IV,
  environment: "stage",
  notifyUrl: "https://example.com/ecpay/logistics/notify",
  senderName: "王小明",
  senderCellPhone: "0912345678",
}

const baseCreateInput = {
  merchantTradeNo: "NLCTEST0001",
  logisticsSubType: "UNIMARTC2C" as const,
  goodsAmount: 1200,
  goodsName: "測試商品",
  receiverStoreId: "131386",
  receiverName: "陳大文",
  receiverCellPhone: "0987654321",
}

describe("端點", () => {
  it("測試站與正式站分開，且物流網域與金流不同", () => {
    expect(mapEndpoint("stage")).toBe("https://logistics-stage.ecpay.com.tw/Express/map")
    expect(mapEndpoint("production")).toBe("https://logistics.ecpay.com.tw/Express/map")
    expect(createEndpoint("stage")).toBe(
      "https://logistics-stage.ecpay.com.tw/Express/Create"
    )
  })

  it("查詢端點是 V5，不是 SDK 範例檔裡過期的 V2", () => {
    expect(queryEndpoint("stage")).toBe(
      "https://logistics-stage.ecpay.com.tw/Helper/QueryLogisticsTradeInfo/V5"
    )
    expect(queryEndpoint("production")).toBe(
      "https://logistics.ecpay.com.tw/Helper/QueryLogisticsTradeInfo/V5"
    )
  })
})

describe("MerchantTradeDate", () => {
  it("固定用 UTC+8 格式化，不受伺服器時區影響", () => {
    // 2026-08-15T01:02:03Z 在 UTC+8 是 09:02:03
    expect(formatLogisticsTradeDate(new Date("2026-08-15T01:02:03.000Z"))).toBe(
      "2026/08/15 09:02:03"
    )
    // 跨日：UTC 的 16:30 是台灣時間隔天 00:30
    expect(formatLogisticsTradeDate(new Date("2026-08-15T16:30:00.000Z"))).toBe(
      "2026/08/16 00:30:00"
    )
  })

  it("月與日補前導零", () => {
    expect(formatLogisticsTradeDate(new Date("2026-01-05T00:00:00.000Z"))).toBe(
      "2026/01/05 08:00:00"
    )
  })
})

describe("電子地圖參數", () => {
  it("帶齊必填欄位並附上可驗證的檢查碼", () => {
    const params = buildMapParams(mapCredentials, {
      merchantTradeNo: "NLMABCDEFGH12345",
      logisticsSubType: "UNIMARTC2C",
      extraData: "ABCDEFGH12345678",
      device: 1,
    })

    expect(params.MerchantID).toBe("2000933")
    expect(params.LogisticsType).toBe("CVS")
    expect(params.LogisticsSubType).toBe("UNIMARTC2C")
    // 線上先付款，不代收貨款
    expect(params.IsCollection).toBe("N")
    expect(params.ServerReplyURL).toBe(mapCredentials.mapReplyUrl)
    expect(params.ExtraData).toBe("ABCDEFGH12345678")
    expect(params.Device).toBe("1")
    expect(verifyLogisticsCmv(params, HASH_KEY, HASH_IV)).toBe(true)
  })

  it("擋下超過 20 字元的 ExtraData（cart id 塞不進去就是這個限制）", () => {
    expect(() =>
      buildMapParams(mapCredentials, {
        merchantTradeNo: "NLMABC",
        logisticsSubType: "UNIMARTC2C",
        extraData: "cart_01K5ZQ7M8N9P0Q1R2S3T4U5V6",
      })
    ).toThrow(/ExtraData/)
  })

  it("擋下 B2C 的物流子類型（帳號類型不符會拿到「找不到加密金鑰」）", () => {
    expect(() =>
      buildMapParams(mapCredentials, {
        merchantTradeNo: "NLMABC",
        logisticsSubType: "UNIMART",
        extraData: "ABC",
      })
    ).toThrow(/物流子類型/)
  })

  it("沒設定 ServerReplyURL 就不讓它送出", () => {
    expect(() =>
      buildMapParams(
        { ...mapCredentials, mapReplyUrl: "" },
        {
          merchantTradeNo: "NLMABC",
          logisticsSubType: "FAMIC2C",
          extraData: "ABC",
        }
      )
    ).toThrow(/ServerReplyURL/)
  })
})

describe("自動送出表單", () => {
  it("把參數值逃脫，避免外部輸入造成 XSS", () => {
    const html = buildAutoSubmitFormHtml("https://example.com/map", {
      ExtraData: '"><script>alert(1)</script>',
    })

    expect(html).not.toContain("<script>alert(1)</script>")
    expect(html).toContain("&quot;&gt;&lt;script&gt;")
    expect(html).toContain('method="post"')
  })
})

describe("建立物流訂單的參數", () => {
  it("帶齊 C2C 必填欄位，且檢查碼可驗證", () => {
    const params = buildCreateOrderParams(createCredentials, baseCreateInput)

    expect(params.LogisticsType).toBe("CVS")
    expect(params.LogisticsSubType).toBe("UNIMARTC2C")
    expect(params.GoodsAmount).toBe("1200")
    expect(params.ReceiverStoreID).toBe("131386")
    expect(params.SenderCellPhone).toBe("0912345678")
    expect(params.ServerReplyURL).toBe(createCredentials.notifyUrl)
    expect(params.MerchantTradeDate).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/)
    expect(verifyLogisticsCmv(params, HASH_KEY, HASH_IV)).toBe(true)
  })

  it("幕後建單不可帶 ClientReplyURL", () => {
    const params = buildCreateOrderParams(createCredentials, baseCreateInput)

    expect(params.ClientReplyURL).toBeUndefined()
  })

  it("UNIMARTC2C 的 CollectionAmount 一律等於 GoodsAmount", () => {
    const params = buildCreateOrderParams(createCredentials, baseCreateInput)

    expect(params.CollectionAmount).toBe("1200")
  })

  it("UNIMARTC2C 的 CollectionAmount 與 GoodsAmount 不一致時擋下來", () => {
    expect(() =>
      buildCreateOrderParams(createCredentials, {
        ...baseCreateInput,
        collectionAmount: 999,
      })
    ).toThrow(/CollectionAmount/)
  })

  it("UNIMARTC2C 的 GoodsName 不可為空", () => {
    expect(() =>
      buildCreateOrderParams(createCredentials, {
        ...baseCreateInput,
        goodsName: undefined,
      })
    ).toThrow(/GoodsName/)
  })

  it("FAMIC2C 沒有 GoodsName 也能建單，且不會硬塞 CollectionAmount", () => {
    const params = buildCreateOrderParams(createCredentials, {
      ...baseCreateInput,
      logisticsSubType: "FAMIC2C",
      receiverStoreId: "006598",
      goodsName: undefined,
    })

    expect(params.GoodsName).toBeUndefined()
    expect(params.CollectionAmount).toBeUndefined()
  })

  it("C2C 的寄件人手機必填且必須是 09 開頭 10 碼", () => {
    expect(() =>
      buildCreateOrderParams(
        { ...createCredentials, senderCellPhone: "" },
        baseCreateInput
      )
    ).toThrow(/寄件人手機/)

    expect(() =>
      buildCreateOrderParams(
        { ...createCredentials, senderCellPhone: "0212345678" },
        baseCreateInput
      )
    ).toThrow(/寄件人手機/)
  })

  it("收件人手機格式錯誤時擋下來", () => {
    expect(() =>
      buildCreateOrderParams(createCredentials, {
        ...baseCreateInput,
        receiverCellPhone: "09123456789",
      })
    ).toThrow(/收件人手機/)
  })

  it("商品金額必須是 1~20000 的整數", () => {
    expect(() =>
      buildCreateOrderParams(createCredentials, { ...baseCreateInput, goodsAmount: 0 })
    ).toThrow(/GoodsAmount/)

    expect(() =>
      buildCreateOrderParams(createCredentials, {
        ...baseCreateInput,
        goodsAmount: 20001,
      })
    ).toThrow(/GoodsAmount/)

    expect(() =>
      buildCreateOrderParams(createCredentials, {
        ...baseCreateInput,
        goodsAmount: 1200.5,
      })
    ).toThrow(/整數/)
  })

  it("門市代碼超過 6 碼時擋下來人工確認，不自作主張截斷", () => {
    expect(() =>
      buildCreateOrderParams(createCredentials, {
        ...baseCreateInput,
        receiverStoreId: "1313860001",
      })
    ).toThrow(/門市代碼/)
  })

  it("ReturnStoreID 只有 7-ELEVEN C2C 會帶上", () => {
    const unimart = buildCreateOrderParams(createCredentials, {
      ...baseCreateInput,
      returnStoreId: "131386",
    })
    expect(unimart.ReturnStoreID).toBe("131386")

    const fami = buildCreateOrderParams(createCredentials, {
      ...baseCreateInput,
      logisticsSubType: "FAMIC2C",
      receiverStoreId: "006598",
      returnStoreId: "006598",
    })
    expect(fami.ReturnStoreID).toBeUndefined()
  })
})

describe("欄位消毒", () => {
  it("GoodsName 去掉綠界禁用的符號並截到 50 字", () => {
    expect(sanitizeGoodsName("超值組合 #1 <限量> & 100%")).toBe("超值組合 1 限量 100")
    expect(sanitizeGoodsName("a".repeat(80))).toHaveLength(50)
  })

  it("姓名去掉圖形符號並截到 10 字", () => {
    expect(sanitizePersonName("陳大文\u{1F600}")).toBe("陳大文")
    expect(sanitizePersonName("a".repeat(20))).toHaveLength(10)
  })
})

describe("建單回應解析", () => {
  it("解析成功回應（pipe 分隔，不是 JSON）", () => {
    const raw =
      "1|MerchantID=2000933&MerchantTradeNo=NLCTEST0001&RtnCode=300&RtnMsg=OK" +
      "&AllPayLogisticsID=1234567890&CVSPaymentNo=F123456789&CVSValidationNo=1234"

    const parsed = parseCreateOrderResponse(raw)

    expect(parsed.success).toBe(true)
    expect(parsed.fields.AllPayLogisticsID).toBe("1234567890")
    expect(parsed.fields.CVSPaymentNo).toBe("F123456789")
    expect(parsed.fields.CVSValidationNo).toBe("1234")
  })

  it("解析失敗回應 0|ErrorMessage", () => {
    const parsed = parseCreateOrderResponse("0|MerchantID Error")

    expect(parsed.success).toBe(false)
    expect(parsed.errorMessage).toBe("MerchantID Error")
  })

  it("完全不合格式的回應不會被當成成功", () => {
    const parsed = parseCreateOrderResponse("<html>503 Service Unavailable</html>")

    expect(parsed.success).toBe(false)
    expect(parsed.errorMessage).toContain("無法解析")
  })
})

describe("呼叫建單 API", () => {
  function fakeFetch(status: number, body: string): typeof fetch {
    return (async () => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => body,
    })) as unknown as typeof fetch
  }

  it("成功時回傳解析結果，並驗證回應的檢查碼", async () => {
    const fields: Record<string, string> = {
      MerchantID: "2000933",
      MerchantTradeNo: "NLCTEST0001",
      RtnCode: "300",
      RtnMsg: "OK",
      AllPayLogisticsID: "1234567890",
      CVSPaymentNo: "F123456789",
    }
    fields.CheckMacValue = calcLogisticsCmv(fields, HASH_KEY, HASH_IV)

    const body = `1|${new URLSearchParams(fields).toString()}`

    const result = await requestCreateLogisticsOrder(
      "stage",
      { MerchantID: "2000933" },
      { hashKey: HASH_KEY, hashIv: HASH_IV },
      { fetchImpl: fakeFetch(200, body) }
    )

    expect(result.success).toBe(true)
    expect(result.checkMacValue).toBe("valid")
    expect(result.fields.CVSPaymentNo).toBe("F123456789")
  })

  it("回應檢查碼不符時標記為 invalid（不會謊稱驗過）", async () => {
    const body =
      "1|MerchantID=2000933&RtnCode=300&AllPayLogisticsID=1&CheckMacValue=DEADBEEF"

    const result = await requestCreateLogisticsOrder(
      "stage",
      { MerchantID: "2000933" },
      { hashKey: HASH_KEY, hashIv: HASH_IV },
      { fetchImpl: fakeFetch(200, body) }
    )

    expect(result.success).toBe(true)
    expect(result.checkMacValue).toBe("invalid")
  })

  it("403 代表被限速，錯誤訊息要講清楚要等 30 分鐘", async () => {
    await expect(
      requestCreateLogisticsOrder(
        "stage",
        { MerchantID: "2000933" },
        { hashKey: HASH_KEY, hashIv: HASH_IV },
        { fetchImpl: fakeFetch(403, "Forbidden") }
      )
    ).rejects.toThrow(/30 分鐘/)
  })

  it("非 200 回應會丟出錯誤而不是當成建單失敗訊息", async () => {
    await expect(
      requestCreateLogisticsOrder(
        "stage",
        { MerchantID: "2000933" },
        { hashKey: HASH_KEY, hashIv: HASH_IV },
        { fetchImpl: fakeFetch(500, "Internal Server Error") }
      )
    ).rejects.toThrow(/HTTP 500/)
  })

  it("HTTP 500 但內容是 0|原因 時，當成綠界的明確拒絕", async () => {
    const result = await requestCreateLogisticsOrder(
      "stage",
      { MerchantID: "2000933" },
      { hashKey: HASH_KEY, hashIv: HASH_IV },
      { fetchImpl: fakeFetch(500, "0|找不到訂單") }
    )

    expect(result.success).toBe(false)
    expect(result.errorMessage).toBe("找不到訂單")
  })

  it("連線失敗會包成可讀的錯誤", async () => {
    const failing = (async () => {
      throw new Error("ETIMEDOUT")
    }) as unknown as typeof fetch

    await expect(
      requestCreateLogisticsOrder(
        "stage",
        { MerchantID: "2000933" },
        { hashKey: HASH_KEY, hashIv: HASH_IV },
        { fetchImpl: failing }
      )
    ).rejects.toThrow(/呼叫綠界建單 API 失敗/)
  })
})

const queryCredentials: QueryOrderCredentials = {
  merchantId: "2000933",
  hashKey: HASH_KEY,
  hashIv: HASH_IV,
  environment: "stage",
}

describe("查詢物流狀態的參數", () => {
  it("AllPayLogisticsID 與 MerchantTradeNo 至少要有一個", () => {
    expect(() =>
      buildQueryParams(queryCredentials, { now: new Date("2026-09-22T00:00:00Z") })
    ).toThrow(/擇一填寫/)
  })

  it("用 AllPayLogisticsID 查詢時，TimeStamp 是當下時間（秒）", () => {
    const now = new Date("2026-09-22T00:00:00.000Z")
    const params = buildQueryParams(queryCredentials, {
      allPayLogisticsId: "1234567890",
      now,
    })

    expect(params.MerchantID).toBe("2000933")
    expect(params.AllPayLogisticsID).toBe("1234567890")
    expect(params.MerchantTradeNo).toBeUndefined()
    expect(params.TimeStamp).toBe(String(Math.floor(now.getTime() / 1000)))
    expect(params.CheckMacValue).toBe(
      calcLogisticsCmv(
        {
          MerchantID: "2000933",
          TimeStamp: String(Math.floor(now.getTime() / 1000)),
          AllPayLogisticsID: "1234567890",
        },
        HASH_KEY,
        HASH_IV
      )
    )
  })

  it("也可以只用 MerchantTradeNo 查詢", () => {
    const params = buildQueryParams(queryCredentials, {
      merchantTradeNo: "NLCTEST0001",
      now: new Date("2026-09-22T00:00:00Z"),
    })

    expect(params.MerchantTradeNo).toBe("NLCTEST0001")
    expect(params.AllPayLogisticsID).toBeUndefined()
  })

  it("兩個都有值時只送 AllPayLogisticsID——實測過兩個一起送，綠界回應會整個沒有 CheckMacValue 欄位", () => {
    const params = buildQueryParams(queryCredentials, {
      allPayLogisticsId: "1234567890",
      merchantTradeNo: "NLCTEST0001",
      now: new Date("2026-09-22T00:00:00Z"),
    })

    expect(params.AllPayLogisticsID).toBe("1234567890")
    expect(params.MerchantTradeNo).toBeUndefined()
  })
})

describe("查詢回應解析", () => {
  it("跟建單回應不同——沒有 1|/0| 前綴，整段就是 URL-encoded 字串", () => {
    const raw =
      "AllPayLogisticsID=1234567890&MerchantTradeNo=NLCTEST0001&LogisticsStatus=3022" +
      "&CVSPaymentNo=D8836193&CVSValidationNo=8931&CheckMacValue=ABCDEF"

    const parsed = parseQueryLogisticsResponse(raw)

    expect(parsed.fields.AllPayLogisticsID).toBe("1234567890")
    expect(parsed.fields.LogisticsStatus).toBe("3022")
    expect(parsed.fields.CVSPaymentNo).toBe("D8836193")
    expect(parsed.fields.CVSValidationNo).toBe("8931")
  })
})

describe("呼叫查詢 API", () => {
  function fakeFetch(status: number, body: string): typeof fetch {
    return (async () => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => body,
    })) as unknown as typeof fetch
  }

  it("成功時回傳解析結果，並驗證回應的檢查碼", async () => {
    const fields: Record<string, string> = {
      AllPayLogisticsID: "1234567890",
      MerchantTradeNo: "NLCTEST0001",
      LogisticsStatus: "3022",
      CVSPaymentNo: "D8836193",
      CVSValidationNo: "8931",
    }
    fields.CheckMacValue = calcLogisticsCmv(fields, HASH_KEY, HASH_IV)

    const body = new URLSearchParams(fields).toString()

    const result = await requestQueryLogisticsTradeInfo(
      "stage",
      { MerchantID: "2000933", AllPayLogisticsID: "1234567890" },
      { hashKey: HASH_KEY, hashIv: HASH_IV },
      { fetchImpl: fakeFetch(200, body) }
    )

    expect(result.checkMacValue).toBe("valid")
    expect(result.fields.LogisticsStatus).toBe("3022")
    expect(result.fields.CVSPaymentNo).toBe("D8836193")
  })

  it("回應檢查碼不符時標記為 invalid", async () => {
    const body =
      "AllPayLogisticsID=1234567890&LogisticsStatus=3022&CheckMacValue=DEADBEEF"

    const result = await requestQueryLogisticsTradeInfo(
      "stage",
      { MerchantID: "2000933", AllPayLogisticsID: "1234567890" },
      { hashKey: HASH_KEY, hashIv: HASH_IV },
      { fetchImpl: fakeFetch(200, body) }
    )

    expect(result.checkMacValue).toBe("invalid")
  })

  it("403 代表被限速，錯誤訊息要講清楚要等 30 分鐘", async () => {
    await expect(
      requestQueryLogisticsTradeInfo(
        "stage",
        { MerchantID: "2000933" },
        { hashKey: HASH_KEY, hashIv: HASH_IV },
        { fetchImpl: fakeFetch(403, "Forbidden") }
      )
    ).rejects.toThrow(/30 分鐘/)
  })

  it("非 200 回應會丟出錯誤", async () => {
    await expect(
      requestQueryLogisticsTradeInfo(
        "stage",
        { MerchantID: "2000933" },
        { hashKey: HASH_KEY, hashIv: HASH_IV },
        { fetchImpl: fakeFetch(500, "Internal Server Error") }
      )
    ).rejects.toThrow(/HTTP 500/)
  })

  it("連線失敗會包成可讀的錯誤", async () => {
    const failing = (async () => {
      throw new Error("ETIMEDOUT")
    }) as unknown as typeof fetch

    await expect(
      requestQueryLogisticsTradeInfo(
        "stage",
        { MerchantID: "2000933" },
        { hashKey: HASH_KEY, hashIv: HASH_IV },
        { fetchImpl: failing }
      )
    ).rejects.toThrow(/呼叫綠界查詢物流狀態 API 失敗/)
  })
})

describe("取消 C2C 物流單（CancelC2COrder）", () => {
  const cancelCredentials = {
    merchantId: "2000933",
    hashKey: HASH_KEY,
    hashIv: HASH_IV,
    environment: "stage" as const,
  }

  const cancelInput = {
    logisticsSubType: "UNIMARTC2C",
    allPayLogisticsId: "3889184",
    cvsPaymentNo: "D8870846",
    cvsValidationNo: "1105",
  }

  function fakeFetch(status: number, body: string): typeof fetch {
    return (async () => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => body,
    })) as unknown as typeof fetch
  }

  it("端點測試站與正式站分開", () => {
    expect(cancelEndpoint("stage")).toBe(
      "https://logistics-stage.ecpay.com.tw/Express/CancelC2COrder"
    )
    expect(cancelEndpoint("production")).toBe(
      "https://logistics.ecpay.com.tw/Express/CancelC2COrder"
    )
  })

  it("參數只有官方列的四個欄位加 MD5 檢查碼", () => {
    const params = buildCancelOrderParams(cancelCredentials, cancelInput)

    expect(Object.keys(params).sort()).toEqual(
      [
        "AllPayLogisticsID",
        "CVSPaymentNo",
        "CVSValidationNo",
        "CheckMacValue",
        "MerchantID",
      ].sort()
    )
    expect(params.CheckMacValue).toMatch(/^[0-9A-F]{32}$/)
    expect(verifyLogisticsCmv(params, HASH_KEY, HASH_IV)).toBe(true)
  })

  it("全家等沒有取消 API 的子類型直接擋下", () => {
    expect(() =>
      buildCancelOrderParams(cancelCredentials, {
        ...cancelInput,
        logisticsSubType: "FAMIC2C",
      })
    ).toThrow(/沒有取消 API/)
  })

  it("缺驗證碼時擋下", () => {
    expect(() =>
      buildCancelOrderParams(cancelCredentials, {
        ...cancelInput,
        cvsValidationNo: "",
      })
    ).toThrow(/CVSValidationNo/)
  })

  // 以下回應字串都是 2026-12-11 在綠界測試站實際打出來的
  it("1|OK 是成功（含官方範例的 xmp 標籤與換行）", () => {
    expect(parseCancelOrderResponse("1|OK").success).toBe(true)
    expect(parseCancelOrderResponse("<xmp>1|OK</xmp>\n").success).toBe(true)
  })

  it("重複取消：取出綠界的錯誤訊息", () => {
    const result = parseCancelOrderResponse("0|統一物流 - 取消訂單失敗(訂單已取消)")

    expect(result.success).toBe(false)
    expect(result.errorMessage).toBe("統一物流 - 取消訂單失敗(訂單已取消)")
  })

  it("驗證碼錯誤：取出綠界的錯誤訊息", () => {
    const result = parseCancelOrderResponse("0|無相關訂單可提供取消。")

    expect(result.success).toBe(false)
    expect(result.errorMessage).toBe("無相關訂單可提供取消。")
  })

  it("空回應算失敗", () => {
    const result = parseCancelOrderResponse("")

    expect(result.success).toBe(false)
    expect(result.errorMessage).toMatch(/沒有回應/)
  })

  it("實際呼叫：成功", async () => {
    const result = await requestCancelLogisticsOrder(
      "stage",
      buildCancelOrderParams(cancelCredentials, cancelInput),
      { fetchImpl: fakeFetch(200, "1|OK") }
    )

    expect(result).toEqual({ success: true, raw: "1|OK", httpStatus: 200 })
  })

  it("實際呼叫：403 代表被限速", async () => {
    await expect(
      requestCancelLogisticsOrder(
        "stage",
        buildCancelOrderParams(cancelCredentials, cancelInput),
        { fetchImpl: fakeFetch(403, "Forbidden") }
      )
    ).rejects.toThrow(/30 分鐘/)
  })

  it("實際呼叫：連線失敗會包成可讀的錯誤", async () => {
    const failing = (async () => {
      throw new Error("ETIMEDOUT")
    }) as unknown as typeof fetch

    await expect(
      requestCancelLogisticsOrder(
        "stage",
        buildCancelOrderParams(cancelCredentials, cancelInput),
        { fetchImpl: failing }
      )
    ).rejects.toThrow(/呼叫綠界取消物流單 API 失敗/)
  })
})
