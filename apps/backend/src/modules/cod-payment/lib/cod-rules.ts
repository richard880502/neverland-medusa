/**
 * 貨到付款資格判斷（純函式）。
 *
 * 為什麼規則不放在 payment provider 裡：Medusa 的 payment provider 是模組
 * 隔離的，authorizePayment() 只拿得到 payment session 的 data 與 context，
 * 看不到購物車／運送方式（跟 ecpay-payment/service.ts 說明「解析不到
 * neverland_settings」同一個原因）。所以「只限超商取貨」改在
 * completeCartWorkflow 的 validate hook 檢查（workflows/hooks/
 * complete-cart-validate.ts），該 hook 在授權付款與建立訂單**之前**執行，
 * 丟錯就會整個中止，不會留下已授權的 COD 付款。
 */

import {
  COD_ALLOWED_SUB_TYPES,
  COD_AMOUNT_MAX,
  COD_AMOUNT_MIN,
} from "./constants"

export interface CodEligibilityInput {
  /** 購物車每個運送方式對應的出貨選項 metadata.ecpay_logistics_sub_type（沒有就 undefined/null） */
  shippingOptionSubTypes: Array<string | null | undefined>
  /** cart.metadata.ecpay_cvs（客人在綠界電子地圖選的門市） */
  storeSelection?: { logistics_sub_type?: string; store_id?: string } | null
  /** 購物車總金額（TWD） */
  total: number
}

export type CodEligibility = { ok: true } | { ok: false; reason: string }

export function evaluateCodEligibility(input: CodEligibilityInput): CodEligibility {
  const subTypes = input.shippingOptionSubTypes.filter(
    (value): value is string => typeof value === "string" && value !== ""
  )

  if (
    input.shippingOptionSubTypes.length === 0 ||
    subTypes.length !== input.shippingOptionSubTypes.length
  ) {
    return { ok: false, reason: "貨到付款僅限超商取貨，請改選超商取貨的運送方式" }
  }

  const allowed = COD_ALLOWED_SUB_TYPES as readonly string[]
  const notAllowed = subTypes.find((subType) => !allowed.includes(subType))

  if (notAllowed) {
    return {
      ok: false,
      reason: `貨到付款只開放 7-11 與全家超商取貨（目前選擇：${notAllowed}）`,
    }
  }

  const selection = input.storeSelection

  if (!selection?.store_id) {
    return { ok: false, reason: "請先選擇取貨門市，才能使用貨到付款" }
  }

  if (!subTypes.every((subType) => subType === selection.logistics_sub_type)) {
    return {
      ok: false,
      reason: "所選門市與運送方式的超商類型不一致，請重新選擇門市",
    }
  }

  const total = Math.round(input.total)

  if (!Number.isFinite(total) || total < COD_AMOUNT_MIN || total > COD_AMOUNT_MAX) {
    return {
      ok: false,
      reason: `貨到付款金額須在 NT$${COD_AMOUNT_MIN}~${COD_AMOUNT_MAX} 之間（目前 NT$${total}）`,
    }
  }

  return { ok: true }
}
