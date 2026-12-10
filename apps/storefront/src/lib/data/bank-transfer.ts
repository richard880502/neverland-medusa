"use server"

import { sdk } from "@lib/config"

export type BankTransferInfo = {
  account_name: string
  bank_name: string
  account_number: string
  instructions: string
  /** 戶名／銀行／帳號都已在後台填好 */
  configured: boolean
}

/**
 * 銀行轉帳的收款人資訊（GET /store/bank-transfer-info，後台 bank_transfer 設定）。
 * 連不上後端或沒設定時回 null——頁面不能因此壞掉（建置時後端也可能連不上）。
 */
export async function getBankTransferInfo(): Promise<BankTransferInfo | null> {
  return sdk.client
    .fetch<{ bank_transfer: BankTransferInfo }>(`/store/bank-transfer-info`, {
      method: "GET",
      cache: "no-store",
    })
    .then(({ bank_transfer }) => bank_transfer)
    .catch(() => null)
}
