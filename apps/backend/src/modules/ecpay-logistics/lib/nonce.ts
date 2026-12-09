/**
 * 電子地圖選店的一次性短碼。
 *
 * 限制來源：綠界電子地圖的 `ExtraData` 只有 20 字元（官方 8795.md），
 * 而 Medusa 的 cart id 是 27 字元。所以帶出去的不是 cart id 而是這裡產生的
 * 短碼，回來時再用短碼查回 cart（映射存在 ecpay_logistics_map_nonce 表）。
 *
 * MerchantTradeNo 同樣受 20 字元限制，所以短碼長度必須讓「前綴 + 短碼」
 * 也塞得下（3 + 16 = 19）。
 */

import crypto from "crypto"

/** ExtraData 的長度上限（官方 8795.md） */
export const EXTRA_DATA_MAX_LENGTH = 20
/** MerchantTradeNo 的長度上限（官方 8795.md / 8809.md） */
export const MERCHANT_TRADE_NO_MAX_LENGTH = 20

export const MAP_NONCE_LENGTH = 16
export const MAP_NONCE_TTL_MS = 30 * 60 * 1000
export const MAP_MERCHANT_TRADE_NO_PREFIX = "NLM"

/** 只用大寫英數：綠界對這兩個欄位的規則是英數字，避免任何編碼爭議 */
const NONCE_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

/**
 * 產生短碼。
 *
 * 用拒絕取樣（丟掉 >= 252 的位元組）而不是直接取模：256 不是 36 的倍數，
 * 直接取模會讓前 4 個字元出現機率略高。這是可猜測性的問題，不是美感問題 ——
 * 短碼是選店結果的唯一身分憑證。
 */
export function generateMapNonce(length = MAP_NONCE_LENGTH): string {
  const limit = 256 - (256 % NONCE_ALPHABET.length)
  let out = ""

  while (out.length < length) {
    const bytes = crypto.randomBytes(length)
    for (const byte of bytes) {
      if (byte >= limit) {
        continue
      }
      out += NONCE_ALPHABET[byte % NONCE_ALPHABET.length]
      if (out.length === length) {
        break
      }
    }
  }

  return out
}

/** 由短碼組出送給綠界的廠商交易編號（保證 <=20 字元） */
export function buildMapMerchantTradeNo(nonce: string): string {
  return `${MAP_MERCHANT_TRADE_NO_PREFIX}${nonce}`.slice(
    0,
    MERCHANT_TRADE_NO_MAX_LENGTH
  )
}

export interface MapNonceLike {
  nonce: string
  cart_id: string
  logistics_sub_type: string
  /** 選店完成後導回的前台網址；null 表示用後台預設值 */
  return_url?: string | null
  expires_at: Date | string
  consumed_at?: Date | string | null
}

export type MapNonceRejection = "not_found" | "expired" | "consumed"

export type MapNonceCheck =
  | { usable: true }
  | { usable: false; reason: MapNonceRejection }

/**
 * 檢查短碼是否還能用。
 *
 * 單次使用 + 有效期是這個機制的安全價值所在：沒有這兩條，短碼就只是一個
 * 永久有效的 cart 別名，任何人拿到就能反覆改寫該 cart 的門市資訊。
 */
export function checkMapNonce(
  record: MapNonceLike | null | undefined,
  now: Date = new Date()
): MapNonceCheck {
  if (!record) {
    return { usable: false, reason: "not_found" }
  }

  if (record.consumed_at) {
    return { usable: false, reason: "consumed" }
  }

  const expiresAt =
    record.expires_at instanceof Date
      ? record.expires_at
      : new Date(record.expires_at)

  if (!(expiresAt.getTime() > now.getTime())) {
    return { usable: false, reason: "expired" }
  }

  return { usable: true }
}

/** 由現在時間算出短碼到期時間 */
export function mapNonceExpiry(
  now: Date = new Date(),
  ttlMs: number = MAP_NONCE_TTL_MS
): Date {
  return new Date(now.getTime() + ttlMs)
}

/**
 * 決定選店完成後要導回哪裡。
 *
 * 優先順序：選店時由前台帶來的 return_url（發出短碼時已驗證過，這裡因為白名單
 * 設定可能在這 30 分鐘內改變，再驗一次）> 後台設定的 checkoutReturnUrl。
 * `validate` 以參數傳入，讓這個函式維持純函式、可單元測試。
 */
export function resolveMapReturnUrl(
  stored: string | null | undefined,
  fallback: string | undefined,
  validate: (candidate: unknown) => string | undefined
): string | undefined {
  return validate(stored) ?? fallback
}
