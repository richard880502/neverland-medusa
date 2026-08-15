/**
 * 綠界 ECPay CheckMacValue 檢查碼演算法。
 *
 * 這是整個串接最容易出錯的一段：綠界要求的 URL encode 是 **.NET 風格**，
 * 跟 JavaScript 的 encodeURIComponent 行為不同（差在 ! ' ( ) * ~ 和空白），
 * 只要有一個字元編碼不同，算出來的檢查碼就會完全不一樣，綠界會直接拒絕交易，
 * 而且錯誤訊息不會告訴你是哪個字元的問題。
 *
 * 實作依據：綠界官方 AI Skill（github.com/ECPay/ECPay-API-Skill）的
 * test-vectors/verify-node.js 參考實作，並用官方的 25 個測試向量驗證。
 * 跑 `npm run test:ecpay-cmv`（或直接 node 執行 lib/__tests__）可重新驗證。
 *
 * 修改這個檔案後務必重跑官方測試向量，不要憑肉眼判斷「應該一樣」。
 */

import crypto from "crypto"

/**
 * PHP urlencode() / Python quote_plus() 等效行為。
 *
 * Node 的 encodeURIComponent 會保留 ! ' ( ) * 不編碼，而 PHP 會編碼；
 * 空白 Node 編成 %20，PHP 編成 +。這裡補齊差異。
 * 注意 ~ 刻意不在這裡處理，由 ecpayUrlEncode 統一加上（對齊官方各語言實作）。
 */
function phpUrlEncode(input: string): string {
  return encodeURIComponent(String(input))
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A")
    .replace(/%20/g, "+")
}

/**
 * 綠界 CheckMacValue 專用的 .NET 相容 URL encode。
 *
 * 順序不能調換：先 PHP 風格編碼 → ~ 轉 %7E → 全部轉小寫 →
 * 再把 .NET 原本就不編碼的字元還原回字面值。
 * （先轉小寫才能用 %2d 這種小寫 pattern 比對還原，順序反了會漏掉。）
 */
export function ecpayUrlEncode(input: string): string {
  let encoded = phpUrlEncode(input).replace(/~/g, "%7E").toLowerCase()

  // .NET 的 HttpUtility.UrlEncode 不會編碼這些字元，要還原成字面值
  const dotNetLiterals: Array<[string, string]> = [
    ["%2d", "-"],
    ["%5f", "_"],
    ["%2e", "."],
    ["%21", "!"],
    ["%2a", "*"],
    ["%28", "("],
    ["%29", ")"],
  ]

  for (const [from, to] of dotNetLiterals) {
    encoded = encoded.split(from).join(to)
  }

  return encoded
}

export type CheckMacValueAlgorithm = "SHA256" | "MD5"

/**
 * 計算 CheckMacValue。
 *
 * 步驟（官方規格）：
 *   1. 參數依 key 的字母順序排序（不分大小寫）
 *   2. 串成 HashKey=xxx&k1=v1&k2=v2...&HashIV=yyy
 *   3. .NET 風格 URL encode（見 ecpayUrlEncode）
 *   4. SHA256（EncryptType=1）或 MD5，取十六進位大寫
 *
 * @param params 要送給綠界的參數（**不包含** CheckMacValue 本身）
 */
export function calculateCheckMacValue(
  params: Record<string, string | number>,
  hashKey: string,
  hashIv: string,
  algorithm: CheckMacValueAlgorithm = "SHA256"
): string {
  const sortedKeys = Object.keys(params).sort((a, b) => {
    const la = a.toLowerCase()
    const lb = b.toLowerCase()
    if (la < lb) return -1
    if (la > lb) return 1
    return 0
  })

  const joined = sortedKeys.map((k) => `${k}=${params[k]}`).join("&")
  const raw = `HashKey=${hashKey}&${joined}&HashIV=${hashIv}`
  const encoded = ecpayUrlEncode(raw)

  return crypto
    .createHash(algorithm === "MD5" ? "md5" : "sha256")
    .update(encoded, "utf8")
    .digest("hex")
    .toUpperCase()
}

/**
 * 驗證綠界回呼的 CheckMacValue。
 *
 * **這是安全邊界，不是可選的**：ReturnURL 是公開端點，任何人都能對它 POST
 * 一組「付款成功」的假資料。沒有驗簽章 = 任何人都能無限免費下單。
 *
 * 用 timingSafeEqual 而非 === 比對，避免時序攻擊洩漏正確值。
 */
export function verifyCheckMacValue(
  payload: Record<string, string | number>,
  hashKey: string,
  hashIv: string,
  algorithm: CheckMacValueAlgorithm = "SHA256"
): boolean {
  const { CheckMacValue: received, ...rest } = payload as Record<string, string>

  if (!received) {
    return false
  }

  const expected = calculateCheckMacValue(rest, hashKey, hashIv, algorithm)

  const a = Buffer.from(expected, "utf8")
  const b = Buffer.from(String(received).toUpperCase(), "utf8")

  if (a.length !== b.length) {
    return false
  }

  return crypto.timingSafeEqual(a, b)
}
