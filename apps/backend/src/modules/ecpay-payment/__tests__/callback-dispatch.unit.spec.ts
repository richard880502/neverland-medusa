/**
 * 回呼分流：取號通知 vs 付款完成通知 vs 失敗 vs 偽造。
 *
 * 這組測試守的是兩個對稱的事故：
 *   - 把「取號成功」當成付款成功 -> 還沒收到錢就出貨
 *   - 把「取號成功」當成付款失敗 -> 客人拿到虛擬帳號，訂單卻被取消
 * 以及信用卡既有行為完全不受影響。
 */

import { calculateCheckMacValue } from "../lib/checkmacvalue"
import { parseCallback, type EcpayPaymentInfo } from "../lib/ecpay-aio"
import {
  buildPaymentInfoSessionData,
  decidePaymentInfoWrite,
  resolvePaymentSessionStatus,
} from "../lib/payment-session-data"

// 綠界官方公開測試帳號（非任何人的私密憑證）
const keys = { hashKey: "pwFHCqoQZGmho4w6", hashIv: "EkRm7iFT261dpevs" }

const SESSION_ID = "payses_01TESTSESSIONID"

/**
 * 補上正確的 CheckMacValue，模擬一筆真的來自綠界的回呼。
 * 會先移除輸入裡既有的 CheckMacValue —— 綠界算檢查碼時本來就不含它自己。
 */
function signed(payload: Record<string, string>): Record<string, string> {
  const params: Record<string, string> = { ...payload }
  delete params.CheckMacValue

  return {
    ...params,
    CheckMacValue: calculateCheckMacValue(params, keys.hashKey, keys.hashIv),
  }
}

const creditPaid = signed({
  MerchantID: "3002607",
  MerchantTradeNo: "NLTEST0001",
  RtnCode: "1",
  RtnMsg: "Succeeded",
  TradeNo: "2608150000000001",
  TradeAmt: "1280",
  PaymentDate: "2026/08/15 14:30:00",
  PaymentType: "Credit_CreditCard",
  TradeDate: "2026/08/15 14:28:00",
  CustomField1: SESSION_ID,
})

const atmTaken = signed({
  MerchantID: "3002607",
  MerchantTradeNo: "NLTEST0002",
  RtnCode: "2",
  RtnMsg: "Get VirtualAccount Succeeded",
  TradeNo: "2608150000000002",
  TradeAmt: "1280",
  TradeDate: "2026/08/15 14:28:00",
  PaymentType: "ATM_TAISHIN",
  BankCode: "812",
  vAccount: "9103522677796478",
  ExpireDate: "2026/08/18",
  CustomField1: SESSION_ID,
})

const atmPaid = signed({
  MerchantID: "3002607",
  MerchantTradeNo: "NLTEST0002",
  RtnCode: "1",
  RtnMsg: "Succeeded",
  TradeNo: "2608150000000002",
  TradeAmt: "1280",
  PaymentDate: "2026/08/17 09:12:00",
  PaymentType: "ATM_TAISHIN",
  TradeDate: "2026/08/15 14:28:00",
  CustomField1: SESSION_ID,
})

const barcodeTaken = signed({
  MerchantID: "3002607",
  MerchantTradeNo: "NLTEST0003",
  RtnCode: "10100073",
  RtnMsg: "Get Code Succeeded",
  TradeNo: "2608150000000003",
  TradeAmt: "1280",
  TradeDate: "2026/08/15 14:28:00",
  PaymentType: "BARCODE_BARCODE",
  Barcode1: "2608157",
  Barcode2: "3453575839504398",
  Barcode3: "000000001280",
  ExpireDate: "2026/08/22 23:59:59",
  CustomField1: SESSION_ID,
})

describe("parseCallback 的回呼分流", () => {
  describe("信用卡（既有行為不可改變）", () => {
    it("RtnCode=1 判定為付款完成", () => {
      const parsed = parseCallback(creditPaid, keys)

      expect(parsed.valid).toBe(true)
      expect(parsed.paid).toBe(true)
      expect(parsed.outcome).toBe("paid")
      expect(parsed.medusaSessionId).toBe(SESSION_ID)
      expect(parsed.amount).toBe(1280)
      expect(parsed.paymentInfo).toBeUndefined()
    })

    it("其他 RtnCode 一律判定為付款失敗", () => {
      const failed = signed({
        ...creditPaid,
        RtnCode: "10100058",
        RtnMsg: "Payment Failed",
      })

      const parsed = parseCallback(failed, keys)

      expect(parsed.valid).toBe(true)
      expect(parsed.paid).toBe(false)
      expect(parsed.outcome).toBe("failed")
      expect(parsed.reason).toContain("Payment Failed")
    })
  })

  describe("ATM", () => {
    it("RtnCode=2 判定為取號成功，而不是付款成功或失敗", () => {
      const parsed = parseCallback(atmTaken, keys)

      expect(parsed.valid).toBe(true)
      expect(parsed.outcome).toBe("payment_info")
      expect(parsed.paid).toBe(false)
      expect(parsed.reason).toBeUndefined()
    })

    it("取號通知帶回虛擬帳號、銀行代碼與繳費期限", () => {
      const parsed = parseCallback(atmTaken, keys)

      expect(parsed.paymentInfo).toMatchObject({
        method: "ATM",
        bankCode: "812",
        vAccount: "9103522677796478",
        expireDate: "2026/08/18",
      })
    })

    it("之後的 RtnCode=1 才是付款完成", () => {
      const parsed = parseCallback(atmPaid, keys)

      expect(parsed.outcome).toBe("paid")
      expect(parsed.paid).toBe(true)
      expect(parsed.paymentInfo).toBeUndefined()
    })
  })

  describe("超商條碼", () => {
    it("RtnCode=10100073 判定為取號成功並帶回三段條碼", () => {
      const parsed = parseCallback(barcodeTaken, keys)

      expect(parsed.outcome).toBe("payment_info")
      expect(parsed.paid).toBe(false)
      expect(parsed.paymentInfo).toMatchObject({
        method: "BARCODE",
        barcode1: "2608157",
        barcode2: "3453575839504398",
        barcode3: "000000001280",
        expireDate: "2026/08/22 23:59:59",
      })
    })

    it("條碼若改用 RtnCode=2 通知也認得（不同文件說法不一致，兩種都收）", () => {
      const withCode2 = signed({ ...barcodeTaken, RtnCode: "2" })

      const parsed = parseCallback(withCode2, keys)

      expect(parsed.outcome).toBe("payment_info")
      expect(parsed.paymentInfo?.method).toBe("BARCODE")
    })
  })

  describe("防誤判", () => {
    it("RtnCode=2 但沒有任何取號欄位時走失敗分支，不會被當成取號", () => {
      const ambiguous = signed({
        MerchantID: "3002607",
        MerchantTradeNo: "NLTEST0004",
        RtnCode: "2",
        RtnMsg: "Unknown",
        TradeNo: "2608150000000004",
        TradeAmt: "1280",
        PaymentType: "Credit_CreditCard",
        CustomField1: SESSION_ID,
      })

      const parsed = parseCallback(ambiguous, keys)

      expect(parsed.outcome).toBe("failed")
      expect(parsed.paid).toBe(false)
    })

    it("竄改過的取號通知驗簽不過，outcome 為 invalid", () => {
      const forged = { ...atmTaken, TradeAmt: "1" }

      const parsed = parseCallback(forged, keys)

      expect(parsed.valid).toBe(false)
      expect(parsed.outcome).toBe("invalid")
      expect(parsed.paid).toBe(false)
      expect(parsed.paymentInfo).toBeUndefined()
    })

    it("沒有 CheckMacValue 的請求一律拒絕", () => {
      const withoutMac: Record<string, string> = { ...atmTaken }
      delete withoutMac.CheckMacValue

      const parsed = parseCallback(withoutMac, keys)

      expect(parsed.valid).toBe(false)
      expect(parsed.outcome).toBe("invalid")
    })
  })
})

describe("取號結果寫入 session 的冪等性", () => {
  const atmInfo: EcpayPaymentInfo = {
    method: "ATM",
    bankCode: "812",
    vAccount: "9103522677796478",
    expireDate: "2026/08/18",
    paymentType: "ATM_TAISHIN",
  }

  const recordInput = {
    merchantTradeNo: "NLTEST0002",
    ecpayTradeNo: "2608150000000002",
    rtnCode: "2",
    rtnMsg: "Get VirtualAccount Succeeded",
    paymentInfo: atmInfo,
    recordedAt: "2026-08-15T06:30:00.000Z",
  }

  const baseData = {
    merchantTradeNo: "NLTEST0002",
    payment_method: "ATM",
    is_async: true,
  }

  it("重複套用同一筆取號結果會得到完全相同的 data", () => {
    const once = buildPaymentInfoSessionData(baseData, recordInput)
    const twice = buildPaymentInfoSessionData(once, recordInput)

    expect(twice).toEqual(once)
  })

  it("不會設定 paid / failed —— 取號不是付款", () => {
    const data = buildPaymentInfoSessionData(baseData, recordInput)

    expect(data.paid).toBeUndefined()
    expect(data.failed).toBeUndefined()
    expect(data.payment_method).toBe("ATM")
    expect(data.ecpay_payment_info).toMatchObject({
      method: "ATM",
      v_account: "9103522677796478",
      bank_code: "812",
      expire_date: "2026/08/18",
    })
  })

  it("已付款的 session 不會被較晚抵達的取號通知蓋掉", () => {
    const decision = decidePaymentInfoWrite({ ...baseData, paid: true })

    expect(decision.apply).toBe(false)
    expect(decision.reason).toContain("已是付款完成狀態")
  })

  it("尚未付款的 session 可以寫入", () => {
    expect(decidePaymentInfoWrite(baseData).apply).toBe(true)
    expect(decidePaymentInfoWrite({}).apply).toBe(true)
    expect(decidePaymentInfoWrite(undefined).apply).toBe(true)
  })
})

describe("resolvePaymentSessionStatus", () => {
  it("paid === true 一律回 authorized，不管有沒有 ecpay_payment_info", () => {
    expect(resolvePaymentSessionStatus({ paid: true })).toBe("authorized")
    expect(
      resolvePaymentSessionStatus({ paid: true, ecpay_payment_info: {} })
    ).toBe("authorized")
  })

  it("有 ecpay_payment_info 但還沒 paid，回 pending_authorization——" +
    "這是讓 Medusa 提早建立訂單、後台顯示待付款的關鍵狀態", () => {
    expect(
      resolvePaymentSessionStatus({ ecpay_payment_info: { method: "ATM" } })
    ).toBe("pending_authorization")
  })

  it("兩者都沒有時（信用卡結帳中、或任何方式都還沒收到回呼）回 pending", () => {
    expect(resolvePaymentSessionStatus({})).toBe("pending")
    expect(resolvePaymentSessionStatus(undefined)).toBe("pending")
    expect(resolvePaymentSessionStatus(null)).toBe("pending")
  })

  it("paid 明確是 false、但有 ecpay_payment_info 時，仍是 pending_authorization" +
    "（不會被 paid 存在但不是 true 這件事誤導成別的狀態）", () => {
    expect(
      resolvePaymentSessionStatus({
        paid: false,
        ecpay_payment_info: { method: "CVS" },
      })
    ).toBe("pending_authorization")
  })
})
