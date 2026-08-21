/**
 * 繳費期限字串解析——重點是時區換算對不對（綠界的時間欄位一律是 UTC+8，
 * 不是伺服器容器的本機時區），這種錯誤不會報錯，只會讓逾期自動取消排程
 * 早取消或晚取消，很難從結果反推。
 */

import { parseExpireDate } from "../lib/expire-date"

describe("parseExpireDate", () => {
  it("ATM 格式（yyyy/MM/dd）補到當天 23:59:59（台灣時間）", () => {
    const parsed = parseExpireDate("2026/08/22")

    expect(parsed).not.toBeNull()
    // 台灣 23:59:59 = UTC 15:59:59（同一天）
    expect(parsed?.toISOString()).toBe("2026-08-22T15:59:59.000Z")
  })

  it("CVS／BARCODE 格式（yyyy/MM/dd HH:mm:ss）保留完整時分秒", () => {
    const parsed = parseExpireDate("2026/08/22 09:30:00")

    expect(parsed).not.toBeNull()
    // 台灣 09:30:00 = UTC 前一天 01:30:00（跨日換算，容易算錯的情境）
    expect(parsed?.toISOString()).toBe("2026-08-22T01:30:00.000Z")
  })

  it("格式不符合時回傳 null，不會拋例外、也不會誤判成任何一個時間點", () => {
    expect(parseExpireDate("")).toBeNull()
    expect(parseExpireDate("2026-08-22")).toBeNull()
    expect(parseExpireDate("not a date")).toBeNull()
    expect(parseExpireDate("2026/08/22 09:30")).toBeNull()
  })

  it("跟現在時間比較時，過期判斷方向正確", () => {
    const pastExpiry = parseExpireDate("2020/01/01")
    const futureExpiry = parseExpireDate("2099/01/01")

    expect(pastExpiry!.getTime() < Date.now()).toBe(true)
    expect(futureExpiry!.getTime() > Date.now()).toBe(true)
  })
})
