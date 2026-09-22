/**
 * 綠界物流兩個回呼的 payload 解析。
 *
 * **這兩個回呼絕對不可共用端點**（欄位、驗簽方式、回應格式全都不同）：
 *
 *   選店結果 map-result：消費者的**瀏覽器**被 POST 過來，要回 HTML 把人導回
 *   結帳頁；官方回傳參數表沒有列 CheckMacValue，所以無法驗簽，改用一次性
 *   短碼（見 nonce.ts）當作真偽依據。
 *
 *   狀態通知 notify：綠界**伺服器**送過來，必須驗 MD5 檢查碼，回應必須是
 *   純文字 1|OK。
 */

import { verifyLogisticsCmv } from "./checkmacvalue"

/** 寫進 cart metadata 的鍵，對應正式站 WooCommerce 的 RY_* 欄位 */
export const CART_METADATA_KEY = "ecpay_cvs"

export interface StoreSelection {
  /** RY_LogisticsSubType */
  logistics_sub_type: string
  /** RY_CVSStoreID */
  store_id: string
  /** RY_CVSStoreName */
  store_name: string
  /** RY_CVSAddress */
  address: string
  /** RY_CVSTelephone。官方註明 UNIMART/UNIMARTC2C 不會回傳，UI 不可假設有值 */
  telephone: string
  /** RY_CVSOutSide。0 = 本島、1 = 離島 */
  out_side: string
  selected_at: string
}

export interface ParsedMapResult {
  ok: boolean
  /** 一次性短碼，用來查回 cart */
  extraData: string
  merchantTradeNo: string
  selection?: StoreSelection
  reason?: string
}

/**
 * 解析電子地圖的選店結果。
 *
 * 刻意只信任「短碼」與「門市欄位」兩件事，不做任何身分推論 ——
 * 這個端點沒有簽章可驗，真偽完全靠短碼（單次使用 + 30 分鐘有效期）。
 */
export function parseMapResult(
  payload: Record<string, unknown>,
  now: Date = new Date()
): ParsedMapResult {
  const get = (key: string): string => {
    const value = payload[key]
    return typeof value === "string" ? value.trim() : ""
  }

  const extraData = get("ExtraData")
  const merchantTradeNo = get("MerchantTradeNo")
  const storeId = get("CVSStoreID")
  const subType = get("LogisticsSubType")

  if (!extraData) {
    return {
      ok: false,
      extraData,
      merchantTradeNo,
      reason: "缺少 ExtraData，無法對回購物車",
    }
  }

  if (!storeId) {
    return {
      ok: false,
      extraData,
      merchantTradeNo,
      reason: "缺少 CVSStoreID，選店結果不完整",
    }
  }

  return {
    ok: true,
    extraData,
    merchantTradeNo,
    selection: {
      logistics_sub_type: subType,
      store_id: storeId,
      store_name: get("CVSStoreName"),
      address: get("CVSAddress"),
      telephone: get("CVSTelephone"),
      out_side: get("CVSOutSide"),
      selected_at: now.toISOString(),
    },
  }
}

export interface ParsedStatusNotification {
  valid: boolean
  merchantTradeNo: string
  allPayLogisticsId: string
  /** 綠界的狀態代碼，字串（綠界以 form 送出，Node 收到的是字串） */
  rtnCode: string
  rtnMsg: string
  updateStatusDate: string
  cvsPaymentNo: string
  cvsValidationNo: string
  reason?: string
}

/**
 * 驗證並解析物流狀態通知。
 *
 * 官方明言「必須驗證 CheckMacValue 正確性，否則自行承擔損失」——
 * 這個端點是公開的，沒有驗簽等於任何人都能偽造「已取貨」。
 *
 * `expectedMerchantId` 是選填的——2026-09-22 查證官方文件的檢查清單
 * （guides/06 的安全檢查項目)另外列了「驗證 MerchantID 為自己的」，
 * 之前這裡沒做。風險本身不高（沒有 HashKey/HashIV 就算 MerchantID
 * 對得上，CheckMacValue 也一定驗不過),但文件明確要求、也不難做，
 * 屬於防禦深度的一環，就一併補上。選填是因為呼叫端（notify/route.ts)
 * 如果還沒在後台設定商店代號,不該讓這裡多一個新的失敗模式擋住既有流程。
 */
export function parseStatusNotification(
  payload: Record<string, unknown>,
  hashKey: string,
  hashIv: string,
  expectedMerchantId?: string
): ParsedStatusNotification {
  const get = (key: string): string => {
    const value = payload[key]
    return value === undefined || value === null ? "" : String(value).trim()
  }

  const base = {
    merchantTradeNo: get("MerchantTradeNo"),
    allPayLogisticsId: get("AllPayLogisticsID"),
    rtnCode: get("RtnCode"),
    rtnMsg: get("RtnMsg"),
    updateStatusDate: get("UpdateStatusDate"),
    cvsPaymentNo: get("CVSPaymentNo"),
    cvsValidationNo: get("CVSValidationNo"),
  }

  const flat: Record<string, string> = {}
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && value !== null) {
      flat[key] = String(value)
    }
  }

  if (!verifyLogisticsCmv(flat, hashKey, hashIv)) {
    return {
      ...base,
      valid: false,
      reason: "CheckMacValue 驗證失敗（可能是偽造的通知，或用錯了金流的 SHA256 金鑰）",
    }
  }

  if (expectedMerchantId && get("MerchantID") !== expectedMerchantId) {
    return {
      ...base,
      valid: false,
      reason: `MerchantID 不是自己的商店代號（收到 ${get("MerchantID") || "(空)"}）`,
    }
  }

  if (!base.merchantTradeNo && !base.allPayLogisticsId) {
    return {
      ...base,
      valid: false,
      reason: "通知沒有帶 MerchantTradeNo 或 AllPayLogisticsID，無法對應物流單",
    }
  }

  return { ...base, valid: true }
}
