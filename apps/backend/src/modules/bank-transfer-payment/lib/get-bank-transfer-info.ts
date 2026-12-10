import type { MedusaContainer } from "@medusajs/framework/types"

import { NEVERLAND_SETTINGS } from "../../neverland-settings"
import type NeverlandSettingsModuleService from "../../neverland-settings/service"
import {
  BANK_TRANSFER_SETTINGS_GROUP,
  DEFAULT_BANK_TRANSFER_INSTRUCTIONS,
} from "./constants"

/** 收款人資訊——這些都是會對客人公開的資料，不含任何金鑰 */
export interface BankTransferInfo {
  account_name: string
  bank_name: string
  account_number: string
  instructions: string
  /** 戶名／銀行／帳號是否都已填好（沒填好時前台不顯示空白的匯款資訊） */
  configured: boolean
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "")

/**
 * 從 neverland-settings 的 `bank_transfer` 群組讀出匯款資訊。
 * 讀取失敗時回傳未設定的狀態（不丟錯），避免匯款資訊問題拖垮訂單信或結帳頁。
 */
export async function getBankTransferInfo(
  container: Pick<MedusaContainer, "resolve">
): Promise<BankTransferInfo> {
  let stored: Record<string, unknown> = {}
  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    stored = await settings.getGroup(BANK_TRANSFER_SETTINGS_GROUP)
  } catch {
    // 忽略，用預設值
  }

  const account_name = str(stored.account_name)
  const bank_name = str(stored.bank_name)
  const account_number = str(stored.account_number)

  return {
    account_name,
    bank_name,
    account_number,
    instructions: str(stored.instructions) || DEFAULT_BANK_TRANSFER_INSTRUCTIONS,
    configured: !!(account_name && bank_name && account_number),
  }
}
