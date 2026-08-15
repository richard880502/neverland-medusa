/**
 * 物流專用的 CheckMacValue 包裝。
 *
 * **物流用 MD5，金流用 SHA256。** 演算法本身完全共用
 * `modules/ecpay-payment/lib/checkmacvalue.ts`（已用綠界官方測試向量驗證過，
 * 不要重寫），但那支函式的預設演算法是 SHA256，物流呼叫端只要漏傳第四個參數
 * 就會靜默算出錯誤的檢查碼 —— 綠界只會回「檢查碼錯誤」，不會告訴你是演算法用錯。
 *
 * 所以這裡包一層：物流的程式碼一律呼叫 calcLogisticsCmv / verifyLogisticsCmv，
 * 不直接呼叫底層函式，讓「忘記傳 MD5」在物流這條路徑上不可能發生。
 */

import {
  calculateCheckMacValue,
  verifyCheckMacValue,
} from "../../ecpay-payment/lib/checkmacvalue"
import type { CheckMacValueAlgorithm } from "../../ecpay-payment/lib/checkmacvalue"

/** 綠界物流 API 固定使用 MD5（官方 7424.md） */
export const LOGISTICS_CMV_ALGORITHM: CheckMacValueAlgorithm = "MD5"

/** 計算物流參數的 CheckMacValue（params 不含 CheckMacValue 本身） */
export function calcLogisticsCmv(
  params: Record<string, string | number>,
  hashKey: string,
  hashIv: string
): string {
  return calculateCheckMacValue(params, hashKey, hashIv, LOGISTICS_CMV_ALGORITHM)
}

/**
 * 驗證綠界物流回呼的 CheckMacValue。
 *
 * 底層用 timingSafeEqual 比對，長度不同直接回 false。
 * 回呼端點是公開的，這是唯一的真偽判斷，不可略過。
 */
export function verifyLogisticsCmv(
  payload: Record<string, string | number>,
  hashKey: string,
  hashIv: string
): boolean {
  return verifyCheckMacValue(payload, hashKey, hashIv, LOGISTICS_CMV_ALGORITHM)
}
