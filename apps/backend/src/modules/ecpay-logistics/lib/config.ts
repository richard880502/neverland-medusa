/**
 * 綠界物流設定的解析。
 *
 * 來源優先順序與金流一致：**後台設定 > 環境變數**。後台改完立即生效，
 * 環境變數是初次部署還沒進後台設定時的回退。
 *
 * ## 為什麼這裡不用 ecpay-payment 的 runtime-config 行程內快取
 *
 * 那個快取是為了繞過「payment provider 的容器解析不到 neverland_settings」
 * 這個模組隔離問題。物流目前的進入點全都是 API 路由與 workflow step，兩者都
 * 跑在 app scope，可以直接解析 neverland_settings，所以不需要那層繞道。
 *
 * 之後若真的做 Medusa fulfillment provider（工作清單 #9），provider 很可能會
 * 遇到同樣的隔離問題，屆時再照 runtime-config.ts 的模式加一份物流專用的快取。
 */

import type { MedusaContainer } from "@medusajs/framework/types"

import { NEVERLAND_SETTINGS } from "../../neverland-settings"
import type NeverlandSettingsModuleService from "../../neverland-settings/service"
import type { EcpayLogisticsEnvironment } from "./constants"
import { ECPAY_LOGISTICS_BASE_URLS } from "./constants"

/** 後台設定的群組鍵，對應 settings-schema.ts */
export const ECPAY_LOGISTICS_SETTINGS_GROUP = "ecpay_logistics"

export interface EcpayLogisticsConfig {
  merchantId: string
  hashKey: string
  hashIv: string
  environment: EcpayLogisticsEnvironment
  /** C2C（店到店）或 B2C（大宗寄件）。目前只實作 C2C */
  cvsType: string
  senderName: string
  senderCellPhone: string
  senderPhone?: string
  /** 電子地圖選店結果要 POST 回來的網址 */
  mapReplyUrl: string
  /** 物流狀態通知網址，必須與 mapReplyUrl 不同 */
  notifyUrl: string
  /** 選完店之後把消費者導回的前台結帳頁 */
  checkoutReturnUrl?: string
}

export interface ResolvedLogisticsConfig {
  config: EcpayLogisticsConfig
  /** 缺少的必填項目（欄位鍵），呼叫端要據此擋下請求並給出可讀的錯誤 */
  missing: string[]
}

type Env = Record<string, string | undefined>

function pick(
  stored: Record<string, unknown>,
  env: Env,
  key: string,
  envKey: string
): string {
  const value = stored[key]
  if (typeof value === "string" && value !== "") {
    return value
  }
  return env[envKey] ?? ""
}

/**
 * 純函式版本：給定後台設定與環境變數，算出最終設定與缺漏欄位。
 * 抽成純函式是為了能單元測試，不需要資料庫。
 */
export function resolveLogisticsConfig(
  stored: Record<string, unknown>,
  env: Env = process.env
): ResolvedLogisticsConfig {
  const environmentRaw = pick(
    stored,
    env,
    "environment",
    "ECPAY_LOGISTICS_ENVIRONMENT"
  )

  const environment: EcpayLogisticsEnvironment =
    environmentRaw === "production" ? "production" : "stage"

  const config: EcpayLogisticsConfig = {
    merchantId: pick(stored, env, "merchant_id", "ECPAY_LOGISTICS_MERCHANT_ID"),
    hashKey: pick(stored, env, "hash_key", "ECPAY_LOGISTICS_HASH_KEY"),
    hashIv: pick(stored, env, "hash_iv", "ECPAY_LOGISTICS_HASH_IV"),
    environment,
    cvsType: pick(stored, env, "cvs_type", "ECPAY_LOGISTICS_CVS_TYPE") || "C2C",
    senderName: pick(stored, env, "sender_name", "ECPAY_LOGISTICS_SENDER_NAME"),
    senderCellPhone: pick(
      stored,
      env,
      "sender_cellphone",
      "ECPAY_LOGISTICS_SENDER_CELLPHONE"
    ),
    senderPhone:
      pick(stored, env, "sender_phone", "ECPAY_LOGISTICS_SENDER_PHONE") ||
      undefined,
    mapReplyUrl: pick(stored, env, "map_reply_url", "ECPAY_LOGISTICS_MAP_REPLY_URL"),
    notifyUrl: pick(stored, env, "notify_url", "ECPAY_LOGISTICS_NOTIFY_URL"),
    checkoutReturnUrl:
      pick(
        stored,
        env,
        "checkout_return_url",
        "ECPAY_LOGISTICS_CHECKOUT_RETURN_URL"
      ) || undefined,
  }

  const missing: string[] = []
  if (!config.merchantId) missing.push("merchant_id")
  if (!config.hashKey) missing.push("hash_key")
  if (!config.hashIv) missing.push("hash_iv")

  return { config, missing }
}

/** 從 container 讀後台設定再套環境變數回退 */
export async function loadLogisticsConfig(
  container: MedusaContainer,
  env: Env = process.env
): Promise<ResolvedLogisticsConfig> {
  let stored: Record<string, unknown> = {}

  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    stored = await settings.getGroup(ECPAY_LOGISTICS_SETTINGS_GROUP)
  } catch {
    // 讀不到後台設定就用環境變數；呼叫端會依 missing 決定要不要擋。
    // 這裡刻意不丟例外，避免後台設定表出問題時整條物流流程直接掛掉。
    stored = {}
  }

  return resolveLogisticsConfig(stored, env)
}

/** 依環境取得綠界物流 API 的網域 */
export function logisticsBaseUrl(
  environment: EcpayLogisticsEnvironment
): string {
  return ECPAY_LOGISTICS_BASE_URLS[environment]
}
