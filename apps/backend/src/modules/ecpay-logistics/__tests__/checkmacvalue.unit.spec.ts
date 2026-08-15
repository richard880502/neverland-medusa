import crypto from "crypto"

import { calculateCheckMacValue } from "../../ecpay-payment/lib/checkmacvalue"
import { calcLogisticsCmv, verifyLogisticsCmv } from "../lib/checkmacvalue"

/** 綠界官方公開的物流 C2C 測試帳號（與金流的那組完全不同） */
const HASH_KEY = "XBERn1YOvpM9nfZc"
const HASH_IV = "h1ONHk4P4yqbl5LK"

/**
 * 這裡的期望值是把官方七步驟**手寫**出來的中間字串再做 MD5，
 * 而不是呼叫同一支函式比對自己，否則測不出演算法錯誤。
 */
function md5Upper(encoded: string): string {
  return crypto.createHash("md5").update(encoded, "utf8").digest("hex").toUpperCase()
}

describe("物流 CheckMacValue（MD5）", () => {
  it("依官方七步驟算出檢查碼：排序、加金鑰、URL encode、轉小寫、MD5、轉大寫", () => {
    const params = {
      MerchantID: "2000933",
      MerchantTradeNo: "NLMAP01",
      LogisticsType: "CVS",
    }

    // HashKey=... & 依 key 不分大小寫排序的參數 & HashIV=...，整串 encode 後轉小寫
    const encoded =
      "hashkey%3dxbern1yovpm9nfzc" +
      "%26logisticstype%3dcvs" +
      "%26merchantid%3d2000933" +
      "%26merchanttradeno%3dnlmap01" +
      "%26hashiv%3dh1onhk4p4yqbl5lk"

    expect(calcLogisticsCmv(params, HASH_KEY, HASH_IV)).toBe(md5Upper(encoded))
  })

  it("空白轉 +、~ 轉 %7E，且 .NET 不編碼的字元還原為字面值", () => {
    const params = {
      ExtraData: "AB C(1)-_.!*~",
      LogisticsSubType: "UNIMARTC2C",
    }

    const encoded =
      "hashkey%3dxbern1yovpm9nfzc" +
      "%26extradata%3dab+c(1)-_.!*%7e" +
      "%26logisticssubtype%3dunimartc2c" +
      "%26hashiv%3dh1onhk4p4yqbl5lk"

    expect(calcLogisticsCmv(params, HASH_KEY, HASH_IV)).toBe(md5Upper(encoded))
  })

  it("用的是 MD5 而不是金流預設的 SHA256", () => {
    const params = { MerchantID: "2000933", LogisticsType: "CVS" }

    const logistics = calcLogisticsCmv(params, HASH_KEY, HASH_IV)
    const paymentDefault = calculateCheckMacValue(params, HASH_KEY, HASH_IV)

    // MD5 是 32 個十六進位字元，SHA256 是 64 個 -- 長度就足以分辨演算法用錯
    expect(logistics).toHaveLength(32)
    expect(paymentDefault).toHaveLength(64)
    expect(logistics).not.toBe(paymentDefault)
    expect(logistics).toBe(calculateCheckMacValue(params, HASH_KEY, HASH_IV, "MD5"))
  })

  it("驗證自己算出來的檢查碼會通過", () => {
    const payload: Record<string, string> = {
      MerchantID: "2000933",
      MerchantTradeNo: "NLC123",
      RtnCode: "300",
      RtnMsg: "訂單建立成功",
      AllPayLogisticsID: "1234567890",
    }
    payload.CheckMacValue = calcLogisticsCmv(payload, HASH_KEY, HASH_IV)

    expect(verifyLogisticsCmv(payload, HASH_KEY, HASH_IV)).toBe(true)
  })

  it("收到的檢查碼是小寫也要能通過（比較前會轉大寫）", () => {
    const payload: Record<string, string> = {
      MerchantID: "2000933",
      RtnCode: "300",
    }
    payload.CheckMacValue = calcLogisticsCmv(payload, HASH_KEY, HASH_IV).toLowerCase()

    expect(verifyLogisticsCmv(payload, HASH_KEY, HASH_IV)).toBe(true)
  })

  it("任何一個欄位被竄改都驗不過", () => {
    const payload: Record<string, string> = {
      MerchantID: "2000933",
      MerchantTradeNo: "NLC123",
      RtnCode: "300",
    }
    payload.CheckMacValue = calcLogisticsCmv(payload, HASH_KEY, HASH_IV)

    // 假裝把狀態改成「已取貨」
    const tampered = { ...payload, RtnCode: "2067" }

    expect(verifyLogisticsCmv(tampered, HASH_KEY, HASH_IV)).toBe(false)
  })

  it("沒有帶 CheckMacValue 直接視為驗證失敗", () => {
    expect(verifyLogisticsCmv({ RtnCode: "300" }, HASH_KEY, HASH_IV)).toBe(false)
  })

  it("用金流的金鑰驗物流通知會失敗（兩套帳號不可混用）", () => {
    const payload: Record<string, string> = { MerchantID: "2000933", RtnCode: "300" }
    payload.CheckMacValue = calcLogisticsCmv(payload, HASH_KEY, HASH_IV)

    expect(
      verifyLogisticsCmv(payload, "pwFHCqoQZGmho4w6", "EkRm7iFT261dpevs")
    ).toBe(false)
  })
})
