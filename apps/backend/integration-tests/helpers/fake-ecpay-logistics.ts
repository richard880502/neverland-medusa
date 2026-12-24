/**
 * 假的綠界物流（建單、查詢），照 2026-12-16 在綠界測試站實測到的行為回應。
 * 物流相關的整合測試共用這一份。
 */

import { calculateCheckMacValue } from "../../src/modules/ecpay-payment/lib/checkmacvalue"
import { TEST_ENV, stubOutgoing } from "./env"

type Mode =
  | "ok"
  /** 連不上 */
  | "down"
  /** 綠界建好了，但回覆沒送到我們這裡 */
  | "reply_lost"
  | "store_closed"
  | "rate_limited"

export const signLogistics = (params: Record<string, string>) =>
  new URLSearchParams({
    ...params,
    CheckMacValue: calculateCheckMacValue(
      params,
      TEST_ENV.ECPAY_LOGISTICS_HASH_KEY,
      TEST_ENV.ECPAY_LOGISTICS_HASH_IV,
      "MD5"
    ),
  }).toString()

export function fakeEcpay() {
  const shipments = new Map<string, URLSearchParams>()
  const state = {
    mode: "ok" as Mode,
    queryDown: false,
    /** 主動查詢時回報的貨態代碼 */
    queryStatus: "300",
  }

  stubOutgoing((request) => {
    if (!request.url.includes("logistics-stage.ecpay.com.tw")) {
      return undefined
    }
    const params = new URLSearchParams(request.body)
    const tradeNo = params.get("MerchantTradeNo") ?? ""

    if (request.url.includes("QueryLogisticsTradeInfo")) {
      if (state.queryDown) return undefined
      if (!shipments.has(tradeNo)) {
        return new Response("0|找不到訂單", { status: 500 })
      }
      return new Response(
        signLogistics({
          MerchantTradeNo: tradeNo,
          AllPayLogisticsID: "1718546",
          CVSPaymentNo: "F0012345",
          CVSValidationNo: "6789",
          LogisticsStatus: state.queryStatus,
          LogisticsType: "CVS_UNIMARTC2C",
        })
      )
    }

    if (state.mode === "down") return undefined
    if (state.mode === "rate_limited") return new Response("", { status: 403 })
    if (shipments.has(tradeNo)) {
      return new Response("0|廠商訂單編號重覆，請重新設定")
    }
    if (state.mode === "store_closed") {
      return new Response("0|門市不存在，請重新選擇取貨門市")
    }

    shipments.set(tradeNo, params)
    if (state.mode === "reply_lost") return undefined

    return new Response(
      `1|${signLogistics({
        MerchantTradeNo: tradeNo,
        AllPayLogisticsID: "1718546",
        CVSPaymentNo: "F0012345",
        CVSValidationNo: "6789",
        RtnCode: "300",
        RtnMsg: "訂單處理中",
      })}`
    )
  })

  return { shipments, state }
}
