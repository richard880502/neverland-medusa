/**
 * 綠界 DoAction API——信用卡請款／退款／取消關帳／放棄。
 *
 * 目前這個專案只會用到 Action=R（退款），由 provider 的 refundPayment()
 * 呼叫（見 ../service.ts）——訂單取消時，Medusa 的 cancelOrderWorkflow 會對
 * 已請款的付款自動呼叫 refundCapturedPaymentsWorkflow，一路轉呼叫到這裡。
 *
 * ⚠️ 官方文件明確指出這支 API **測試環境不可用**（無法實際授權/請退款）。
 * 呼叫端（service.ts 的 refundPayment）在送出前必須先擋 environment !== "production"，
 * 這裡不重複檢查，只負責組參數、送出、解析回應——單純把「能不能呼叫」跟
 * 「怎麼呼叫」分開，跟這個模組其他 lib 檔案一樣的切法。
 */

import { calculateCheckMacValue } from "./checkmacvalue"

export const ECPAY_DO_ACTION_ENDPOINT =
  "https://payment.ecpay.com.tw/CreditDetail/DoAction"

/** C=請款(關帳) R=退款 E=取消關帳 N=放棄請款。這個專案目前只會傳 "R"。 */
export type EcpayDoActionCode = "C" | "R" | "E" | "N"

export interface DoActionOptions {
  merchantId: string
  hashKey: string
  hashIv: string
}

export interface DoActionInput {
  merchantTradeNo: string
  /** 綠界交易編號——是 TradeNo，不是我們自己送出的 MerchantTradeNo */
  ecpayTradeNo: string
  action: EcpayDoActionCode
  /** Action=R 時是欲退款的金額（可小於原交易金額，即部分退款） */
  totalAmount: number
}

export type DoActionResult =
  | { ok: true; rtnCode: string; rtnMsg: string; raw: Record<string, string> }
  | { ok: false; reason: string }

/**
 * 解析 DoAction 的回應本文。
 *
 * 官方 API 文件只列出回傳欄位（MerchantID/MerchantTradeNo/TradeNo/RtnCode/
 * RtnMsg），沒有明確寫死線路格式是 `key=value&...`（跟同協議家族的
 * QueryTradeInfo 一樣，見 query-trade-info.ts）還是純 `RtnCode|RtnMsg`
 * 字串（官方 PHP SDK 範例的程式碼註解是這樣寫的）——兩種都可能，所以兩種
 * 都試：先當 querystring 解析，抓得到 RtnCode 就用；抓不到再退而求其次，
 * 把整個字串當成用 `|` 分隔的 RtnCode/RtnMsg。哪一種格式正確要等正式環境
 * 第一次真的呼叫才能確認（這支 API 沒有測試環境可以事先驗證）。
 */
export function parseDoActionResponse(body: string): Record<string, string> {
  const trimmed = body.trim()

  if (trimmed.includes("=")) {
    const result: Record<string, string> = {}
    for (const pair of trimmed.split("&")) {
      if (!pair) continue
      const [key, ...rest] = pair.split("=")
      if (!key) continue
      result[decodeURIComponent(key)] = decodeURIComponent(rest.join("=") ?? "")
    }
    if (result.RtnCode) {
      return result
    }
  }

  const [rtnCode, ...rtnMsgParts] = trimmed.split("|")
  return { RtnCode: rtnCode ?? "", RtnMsg: rtnMsgParts.join("|") }
}

/**
 * 呼叫綠界 DoAction。**只在正式環境可用**，呼叫前請先確認 environment。
 */
export async function doAction(
  input: DoActionInput,
  options: DoActionOptions
): Promise<DoActionResult> {
  const params: Record<string, string> = {
    MerchantID: options.merchantId,
    MerchantTradeNo: input.merchantTradeNo,
    TradeNo: input.ecpayTradeNo,
    Action: input.action,
    TotalAmount: String(input.totalAmount),
  }

  params.CheckMacValue = calculateCheckMacValue(params, options.hashKey, options.hashIv)

  let response: Response
  try {
    response = await fetch(ECPAY_DO_ACTION_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
    })
  } catch (error) {
    return {
      ok: false,
      reason: `HTTP 請求失敗：${error instanceof Error ? error.message : String(error)}`,
    }
  }

  if (!response.ok) {
    return { ok: false, reason: `綠界回應非 2xx：HTTP ${response.status}` }
  }

  const text = await response.text()
  const raw = parseDoActionResponse(text)

  if (!raw.RtnCode) {
    return { ok: false, reason: `回應格式無法解析：${text.slice(0, 200)}` }
  }

  return { ok: true, rtnCode: raw.RtnCode, rtnMsg: raw.RtnMsg ?? "", raw }
}
