import { createHash } from "node:crypto"

/**
 * 帶連結的信（重設密碼、驗證）用連結裡的 token 當編號：每次申請都是新的一封，
 * 同一次申請重寄則是同一封。只存雜湊，編號會出現在紀錄裡，不能放可用的 token。
 */
export function emailKeyFromToken(prefix: string, token: string): string {
  return `${prefix}:${createHash("sha256").update(token).digest("hex").slice(0, 32)}`
}
