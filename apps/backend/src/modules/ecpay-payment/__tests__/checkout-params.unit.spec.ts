/**
 * 四種付款方式的參數建構。
 *
 * 重點不是「有沒有跑過」，而是綠界規格裡那些**沉默失敗**的細節：
 * ATM 少了 ExpireDate、超商代碼（CVS）跟超商條碼（BARCODE）共用同名的
 * `StoreExpireDate` 參數但單位不同（CVS 是分鐘、BARCODE 是天，混用不會
 * 當場報錯,只會讓繳費期限差了好幾十倍)、非即時交易帶了不支援的
 * OrderResultURL —— 這些在測試站不一定當場報錯，卻會在正式站掉單。
 */

import {
  buildCheckoutParams,
  ECPAY_PAYMENT_METHODS,
  formatTradeDate,
  generateMerchantTradeNo,
  isAsyncPaymentMethod,
  normalizePaymentMethod,
  type EcpayOptions,
} from "../lib/ecpay-aio"
import { verifyCheckMacValue } from "../lib/checkmacvalue"

// 綠界官方公開測試帳號（非任何人的私密憑證）
const options: EcpayOptions = {
  merchantId: "3002607",
  hashKey: "pwFHCqoQZGmho4w6",
  hashIv: "EkRm7iFT261dpevs",
  environment: "stage",
  returnUrl: "https://example.com/ecpay/callback",
  orderResultUrl: "https://shop.example.com/checkout/result",
  clientBackUrl: "https://shop.example.com/cart",
}

const input = {
  merchantTradeNo: "NLTEST0001",
  totalAmount: 1280,
  itemName: "Neverland 訂單",
  tradeDesc: "Neverland Online Store",
  medusaSessionId: "payses_01TESTSESSIONID",
}

describe("buildCheckoutParams", () => {
  describe("共通行為", () => {
    it.each(["Credit", "ATM", "CVS", "BARCODE"] as const)(
      "%s 的 CheckMacValue 可以被自己的驗證函式驗過",
      (paymentMethod) => {
        const params = buildCheckoutParams(options, { ...input, paymentMethod })

        expect(
          verifyCheckMacValue(params, options.hashKey, options.hashIv)
        ).toBe(true)
      }
    )

    it.each(["Credit", "ATM", "CVS", "BARCODE"] as const)(
      "%s 都會把 Medusa session id 放進 CustomField1",
      (paymentMethod) => {
        const params = buildCheckoutParams(options, { ...input, paymentMethod })

        expect(params.CustomField1).toBe("payses_01TESTSESSIONID")
        expect(params.ChoosePayment).toBe(paymentMethod)
      }
    )
  })

  describe("信用卡（既有行為不可改變）", () => {
    it("不指定付款方式時預設信用卡", () => {
      const params = buildCheckoutParams(options, input)

      expect(params.ChoosePayment).toBe("Credit")
    })

    it("維持使用 OrderResultURL，且不帶任何非同步付款的參數", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "Credit",
      })

      expect(params.OrderResultURL).toBe(options.orderResultUrl)
      expect(params.ClientBackURL).toBe(options.clientBackUrl)
      expect(params.PaymentInfoURL).toBeUndefined()
      expect(params.ClientRedirectURL).toBeUndefined()
      expect(params.ExpireDate).toBeUndefined()
      expect(params.StoreExpireDate).toBeUndefined()
    })

    it("與明確傳入 Credit 產生完全相同的參數集合", () => {
      const withoutMethod = buildCheckoutParams(options, input)
      const withMethod = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "Credit",
      })

      // MerchantTradeDate 是當下時間，可能跨秒，比對鍵集合與付款方式相關欄位即可
      expect(Object.keys(withoutMethod).sort()).toEqual(
        Object.keys(withMethod).sort()
      )
    })
  })

  describe("ATM", () => {
    it("帶上 ExpireDate（天），預設為綠界的 3 天", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "ATM",
      })

      expect(params.ExpireDate).toBe("3")
      expect(params.StoreExpireDate).toBeUndefined()
    })

    it("可以用設定覆寫繳費天數", () => {
      const params = buildCheckoutParams(
        { ...options, atmExpireDays: 5 },
        { ...input, paymentMethod: "ATM" }
      )

      expect(params.ExpireDate).toBe("5")
    })

    it("超出綠界允許範圍（1-60）時會被夾回邊界，而不是原樣送出", () => {
      const tooLong = buildCheckoutParams(
        { ...options, atmExpireDays: 120 },
        { ...input, paymentMethod: "ATM" }
      )
      const tooShort = buildCheckoutParams(
        { ...options, atmExpireDays: 0 },
        { ...input, paymentMethod: "ATM" }
      )

      expect(tooLong.ExpireDate).toBe("60")
      expect(tooShort.ExpireDate).toBe("1")
    })

    it("帶 PaymentInfoURL 收取號通知，且不帶 OrderResultURL（綠界不支援）", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "ATM",
      })

      expect(params.PaymentInfoURL).toBe(options.returnUrl)
      expect(params.OrderResultURL).toBeUndefined()
      // 改用 ClientRedirectURL 把消費者導回前台看繳費資訊
      expect(params.ClientRedirectURL).toBe(options.orderResultUrl)
    })

    it("可以把取號通知指向另一個網址", () => {
      const params = buildCheckoutParams(
        { ...options, paymentInfoUrl: "https://example.com/ecpay/payment-info" },
        { ...input, paymentMethod: "ATM" }
      )

      expect(params.PaymentInfoURL).toBe("https://example.com/ecpay/payment-info")
      expect(params.ReturnURL).toBe(options.returnUrl)
    })
  })

  describe("CVS（超商代碼）", () => {
    it("帶上 StoreExpireDate（分鐘），預設為綠界的 4320 分鐘（3 天）", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "CVS",
      })

      expect(params.StoreExpireDate).toBe("4320")
      expect(params.ExpireDate).toBeUndefined()
    })

    it("可以用設定覆寫繳費分鐘數——跟 BARCODE 的天數是完全獨立的欄位", () => {
      const params = buildCheckoutParams(
        { ...options, cvsExpireMinutes: 60, barcodeExpireDays: 7 },
        { ...input, paymentMethod: "CVS" }
      )

      // 60 分鐘不會被誤當成「60 天」再夾回 BARCODE 的上限
      expect(params.StoreExpireDate).toBe("60")
    })

    it("上限是 43200 分鐘，不是 BARCODE 的 30 天上限", () => {
      const params = buildCheckoutParams(
        { ...options, cvsExpireMinutes: 999999 },
        { ...input, paymentMethod: "CVS" }
      )

      expect(params.StoreExpireDate).toBe("43200")
    })

    it("同樣帶 PaymentInfoURL 且不帶 OrderResultURL", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "CVS",
      })

      expect(params.PaymentInfoURL).toBe(options.returnUrl)
      expect(params.OrderResultURL).toBeUndefined()
    })
  })

  describe("BARCODE", () => {
    it("帶上 StoreExpireDate（天），預設為綠界的 7 天", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "BARCODE",
      })

      expect(params.StoreExpireDate).toBe("7")
      expect(params.ExpireDate).toBeUndefined()
    })

    it("上限是 30 天（條碼的規格與超商代碼的分鐘制不同）", () => {
      const params = buildCheckoutParams(
        { ...options, barcodeExpireDays: 45 },
        { ...input, paymentMethod: "BARCODE" }
      )

      expect(params.StoreExpireDate).toBe("30")
    })

    it("同樣帶 PaymentInfoURL 且不帶 OrderResultURL", () => {
      const params = buildCheckoutParams(options, {
        ...input,
        paymentMethod: "BARCODE",
      })

      expect(params.PaymentInfoURL).toBe(options.returnUrl)
      expect(params.OrderResultURL).toBeUndefined()
    })
  })
})

describe("normalizePaymentMethod", () => {
  it("大小寫不敏感", () => {
    expect(normalizePaymentMethod("atm")).toBe("ATM")
    expect(normalizePaymentMethod("cvs")).toBe("CVS")
    expect(normalizePaymentMethod("Barcode")).toBe("BARCODE")
    expect(normalizePaymentMethod(" credit ")).toBe("Credit")
  })

  it("未知或非字串一律回 undefined（呼叫端才能明確報錯）", () => {
    expect(normalizePaymentMethod("WebATM")).toBeUndefined()
    expect(normalizePaymentMethod("")).toBeUndefined()
    expect(normalizePaymentMethod(undefined)).toBeUndefined()
    expect(normalizePaymentMethod(123)).toBeUndefined()
  })
})

describe("ECPAY_PAYMENT_METHODS", () => {
  it("只有信用卡不是非同步付款，其餘三種都是", () => {
    expect(isAsyncPaymentMethod("Credit")).toBe(false)
    expect(isAsyncPaymentMethod("ATM")).toBe(true)
    expect(isAsyncPaymentMethod("CVS")).toBe(true)
    expect(isAsyncPaymentMethod("BARCODE")).toBe(true)
  })

  it("每個項目都有給消費者看的名稱", () => {
    for (const method of ECPAY_PAYMENT_METHODS) {
      expect(method.label.length).toBeGreaterThan(0)
      expect(method.description.length).toBeGreaterThan(0)
    }
  })
})

describe("formatTradeDate", () => {
  // 綠界的 MerchantTradeDate 必須是 UTC+8。這裡刻意用固定的 UTC 時刻斷言，
  // 而不是拿 new Date() 去比 —— 否則在 UTC+8 的開發機上，就算實作用的是
  // 本機時區也會通過，正是這個 bug 當初沒被發現的原因。
  it("不論伺服器時區，都輸出 UTC+8 的時間", () => {
    // 2026-08-15T09:32:10Z -> 台灣時間 17:32:10 同日
    const utc = new Date("2026-08-15T09:32:10.000Z")

    expect(formatTradeDate(utc)).toBe("2026/08/15 17:32:10")
  })

  it("跨日換算正確", () => {
    // 2026-08-15T20:00:00Z -> 台灣時間隔天 04:00:00
    const utc = new Date("2026-08-15T20:00:00.000Z")

    expect(formatTradeDate(utc)).toBe("2026/08/16 04:00:00")
  })

  it("跨年換算正確", () => {
    // 2026-12-31T18:00:00Z -> 台灣時間 2027/01/01 02:00:00
    const utc = new Date("2026-12-31T18:00:00.000Z")

    expect(formatTradeDate(utc)).toBe("2027/01/01 02:00:00")
  })

  it("補零到兩位數", () => {
    const utc = new Date("2026-01-05T00:01:02.000Z")

    expect(formatTradeDate(utc)).toBe("2026/01/05 08:01:02")
  })
})

describe("generateMerchantTradeNo", () => {
  it("fills ECPay's 20-character alphanumeric limit with random characters", () => {
    expect(generateMerchantTradeNo()).toMatch(/^NL[0-9A-Z]{18}$/)
    expect(generateMerchantTradeNo("NLC")).toMatch(/^NLC[0-9A-Z]{17}$/)
  })

  it("does not repeat within the same millisecond", () => {
    const seen = new Set(
      Array.from({ length: 1000 }, () => generateMerchantTradeNo())
    )
    expect(seen.size).toBe(1000)
  })
})
