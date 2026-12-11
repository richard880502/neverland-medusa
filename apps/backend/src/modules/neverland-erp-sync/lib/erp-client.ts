/**
 * `~/Desktop/neverland-erp`（stockflow-erp）的整合 API client。
 *
 * 憑證來源改成跟 ECPay 物流一樣的「後台設定 > 環境變數」（見
 * `ecpay-logistics/lib/config.ts` 的 `resolveLogisticsConfig`/
 * `loadLogisticsConfig` 拆法，這裡直接套用同一個模式）——這兩個函式
 * 呼叫點都是 workflow step，跑在 app scope，可以直接解析
 * `neverland_settings`，不需要像 payment provider 那樣額外做行程內快取
 * （那是因為 payment provider 有獨立的 Awilix 容器隔離問題，這裡沒有）。
 *
 * 跟 `query-trade-info.ts` 同一種寫法：回傳 discriminated `{ok:true|false}`
 * 結果，不 throw——呼叫端（workflow）要能區分「ERP 說這個 SKU 不存在」
 * 這種業務錯誤跟「網路逾時」，兩者都不該被當成沒發生過，但處理方式不同
 * （前者要停下來等人補 SKU，後者單純排程重試就好）。
 */

import type { MedusaContainer } from "@medusajs/framework/types"

import { NEVERLAND_SETTINGS } from "../../neverland-settings"
import type NeverlandSettingsModuleService from "../../neverland-settings/service"

const REQUEST_TIMEOUT_MS = 10_000
export const ERP_SETTINGS_GROUP = "erp"

type Env = Record<string, string | undefined>

export interface ErpConnectionConfig {
  baseUrl: string
  apiKey: string
}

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
 * 純函式版本，方便單元測試（不用真的解析 container）。
 */
export function resolveErpConfig(
  stored: Record<string, unknown>,
  env: Env = process.env
): ErpConnectionConfig | null {
  const baseUrl = pick(stored, env, "api_base_url", "ERP_API_BASE_URL")
  const apiKey = pick(stored, env, "api_key", "ERP_API_KEY")

  if (!baseUrl || !apiKey) {
    return null
  }

  return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey }
}

/** 從 container 讀後台設定再套環境變數回退；讀不到後台設定就只用環境變數。 */
export async function loadErpConfig(
  container: MedusaContainer,
  env: Env = process.env
): Promise<ErpConnectionConfig | null> {
  let stored: Record<string, unknown> = {}

  try {
    const settings =
      container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
    stored = await settings.getGroup(ERP_SETTINGS_GROUP)
  } catch {
    // 讀不到後台設定就用環境變數；呼叫端會依 resolveErpConfig 回傳 null
    // 決定要不要擋。這裡刻意不丟例外，避免後台設定表出問題時整條同步流程掛掉。
    stored = {}
  }

  return resolveErpConfig(stored, env)
}

export interface ErpOrderSyncItem {
  sku: string
  quantity: number
  unitPrice?: number
}

export interface ErpOrderSyncPayload {
  orderId: string
  items: ErpOrderSyncItem[]
}

export type ErpOrderSyncResult =
  | { ok: true; movements: unknown[] }
  | { ok: false; reason: string }

export interface ErpEnsureProductItem {
  sku: string
  name: string
}

export type ErpEnsureProductsResult =
  | { ok: true; created: string[]; alreadyExisted: string[] }
  | { ok: false; reason: string }

export type ErpPingResult = { ok: true } | { ok: false; reason: string }

export interface ErpInventoryItem {
  sku: string
  name: string
  size: string | null
  listPrice: number | null
  active: boolean
  warehouse: number
  createdAt: string
  updatedAt: string
}

export type ErpInventoryResult =
  | { ok: true; items: ErpInventoryItem[] }
  | { ok: false; reason: string }

export type ErpCancelOrderResult =
  | { ok: true; status: "canceled" | "already_canceled"; reversed: number }
  | { ok: false; reason: string }

async function callErp(
  container: MedusaContainer,
  path: string,
  init: { method: "GET" | "POST"; body?: unknown }
): Promise<
  { ok: true; status: number; data: unknown } | { ok: false; reason: string }
> {
  const config = await loadErpConfig(container)

  if (!config) {
    return {
      ok: false,
      reason:
        "ERP 整合尚未設定（後台「Neverland 設定」的 ERP 整合區塊，或環境變數 ERP_API_BASE_URL/ERP_API_KEY）",
    }
  }

  let response: Response
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method: init.method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    return {
      ok: false,
      reason: `呼叫 ERP 失敗：${error instanceof Error ? error.message : String(error)}`,
    }
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const message =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: unknown }).error)
        : `HTTP ${response.status}`
    return { ok: false, reason: `ERP 回應錯誤：${message}` }
  }

  return { ok: true, status: response.status, data }
}

export async function syncOrderToErp(
  container: MedusaContainer,
  payload: ErpOrderSyncPayload
): Promise<ErpOrderSyncResult> {
  const result = await callErp(container, "/api/integrations/medusa/orders", {
    method: "POST",
    body: payload,
  })

  if (!result.ok) {
    return { ok: false, reason: result.reason }
  }

  // ERP 端可能直接回傳陣列，也可能包一層 { movements: [...] }——兩種都接受，
  // 不因為回應形狀的小差異就整個判定失敗（這裡只是拿來記錄稽核用，不逐筆解析內容）。
  const data = result.data
  const movements = Array.isArray(data)
    ? data
    : Array.isArray((data as { movements?: unknown } | null)?.movements)
      ? ((data as { movements: unknown[] }).movements)
      : []

  return { ok: true, movements }
}

export async function ensureProductsInErp(
  container: MedusaContainer,
  items: ErpEnsureProductItem[]
): Promise<ErpEnsureProductsResult> {
  const result = await callErp(
    container,
    "/api/integrations/medusa/products",
    { method: "POST", body: { items } }
  )

  if (!result.ok) {
    return { ok: false, reason: result.reason }
  }

  const data = result.data as
    | { created?: unknown; alreadyExisted?: unknown }
    | null

  return {
    ok: true,
    created: Array.isArray(data?.created) ? (data.created as string[]) : [],
    alreadyExisted: Array.isArray(data?.alreadyExisted)
      ? (data.alreadyExisted as string[])
      : [],
  }
}

/** 給後台「測試連線」按鈕用——只驗證網址/金鑰是否正確，不做任何資料庫寫入。 */
export async function pingErp(container: MedusaContainer): Promise<ErpPingResult> {
  const result = await callErp(container, "/api/integrations/medusa/ping", {
    method: "GET",
  })

  if (!result.ok) {
    return { ok: false, reason: result.reason }
  }

  return { ok: true }
}

export async function fetchErpInventory(
  container: MedusaContainer,
  skus?: string[]
): Promise<ErpInventoryResult> {
  const uniqueSkus = [...new Set((skus ?? []).map((sku) => sku.trim()).filter(Boolean))]
  const query = uniqueSkus.length
    ? `?skus=${encodeURIComponent(uniqueSkus.join(","))}`
    : ""
  const result = await callErp(
    container,
    `/api/integrations/medusa/inventory${query}`,
    { method: "GET" }
  )
  if (!result.ok) return result
  const items = (result.data as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) {
    return { ok: false, reason: "ERP 庫存回應格式錯誤" }
  }
  return { ok: true, items: items as ErpInventoryItem[] }
}

export async function cancelOrderInErp(
  container: MedusaContainer,
  orderId: string
): Promise<ErpCancelOrderResult> {
  const result = await callErp(
    container,
    "/api/integrations/medusa/orders/cancel",
    { method: "POST", body: { orderId } }
  )
  if (!result.ok) return result
  const data = result.data as { status?: unknown; reversed?: unknown } | null
  if (data?.status !== "canceled" && data?.status !== "already_canceled") {
    return { ok: false, reason: "ERP 訂單沖銷回應格式錯誤" }
  }
  return {
    ok: true,
    status: data.status,
    reversed: Number(data.reversed) || 0,
  }
}
