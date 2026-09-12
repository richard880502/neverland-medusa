/**
 * DoAction 回應解析——這支 API 沒有測試環境，官方文件也沒寫死線路格式，
 * 所以刻意支援兩種可能格式（querystring 與純 `RtnCode|RtnMsg`），這裡鎖住
 * 兩種格式都要能正確解析，避免正式環境第一次真的呼叫時因為猜錯格式而
 * 讓退款結果誤判成失敗（或更糟：誤判成成功）。
 */

import { parseDoActionResponse } from "../lib/do-action"

describe("parseDoActionResponse", () => {
  it("querystring 格式（跟 QueryTradeInfo 同協議家族）", () => {
    const result = parseDoActionResponse(
      "MerchantID=3002607&MerchantTradeNo=NL20260908ABC123&TradeNo=2609081234567890&RtnCode=1&RtnMsg=%E4%BA%A4%E6%98%93%E6%88%90%E5%8A%9F"
    )

    expect(result.RtnCode).toBe("1")
    expect(result.RtnMsg).toBe("交易成功")
    expect(result.TradeNo).toBe("2609081234567890")
  })

  it("純 RtnCode|RtnMsg 字串格式（PHP SDK 範例註解描述的格式）", () => {
    const result = parseDoActionResponse("1|OK")

    expect(result.RtnCode).toBe("1")
    expect(result.RtnMsg).toBe("OK")
  })

  it("失敗訊息裡帶有 | 字元時，RtnMsg 保留完整內容不被截斷", () => {
    const result = parseDoActionResponse("10200047|訂單金額有誤|已關帳")

    expect(result.RtnCode).toBe("10200047")
    expect(result.RtnMsg).toBe("訂單金額有誤|已關帳")
  })

  it("querystring 格式但沒有 RtnCode 欄位時，退回當成 RtnCode|RtnMsg 解析", () => {
    // 防呆：萬一回應剛好含有 = 字元（例如 RtnMsg 本身帶了 =），
    // 不能因為 includes("=") 就誤判成 querystring 而漏掉 RtnCode。
    const result = parseDoActionResponse("0|參數格式錯誤，缺少 TradeNo=xxx")

    expect(result.RtnCode).toBe("0")
  })
})
