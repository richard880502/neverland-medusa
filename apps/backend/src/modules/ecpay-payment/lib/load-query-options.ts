/**
 * 讀取綠界 API 所需的憑證：優先用後台設定，其次環境變數。
 *
 * 逾期取消排程與付款補查（QueryTradeInfo）都要同一組憑證，抽成這支函式，
 * 避免兩處各自讀設定、讀出不同結果。
 */

import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { NEVERLAND_SETTINGS } from "../../neverland-settings"
import type NeverlandSettingsModuleService from "../../neverland-settings/service"
import type { QueryTradeInfoOptions } from "./query-trade-info"
import { describeError } from "../../../lib/describe-error"

export async function loadEcpayQueryOptions(
  container: MedusaContainer
): Promise<QueryTradeInfoOptions | null> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  let ecpaySettings: Record<string, unknown> = {}
  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    ecpaySettings = await settings.getGroup("ecpay")
  } catch (error) {
    logger.warn(
      `[ecpay-query-options] 讀取後台設定失敗，改用環境變數：${describeError(error)}`
    )
  }

  const merchantId =
    (typeof ecpaySettings.merchant_id === "string" && ecpaySettings.merchant_id) ||
    process.env.ECPAY_MERCHANT_ID
  const hashKey =
    (typeof ecpaySettings.hash_key === "string" && ecpaySettings.hash_key) ||
    process.env.ECPAY_HASH_KEY
  const hashIv =
    (typeof ecpaySettings.hash_iv === "string" && ecpaySettings.hash_iv) ||
    process.env.ECPAY_HASH_IV
  const environment =
    ((typeof ecpaySettings.environment === "string" && ecpaySettings.environment) ||
      process.env.ECPAY_ENVIRONMENT) === "production"
      ? "production"
      : "stage"

  if (!merchantId || !hashKey || !hashIv) {
    logger.error(
      "[ecpay-query-options] 綠界設定不完整（缺 merchant_id/hash_key/hash_iv）。"
    )
    return null
  }

  return { merchantId, hashKey, hashIv, environment }
}
