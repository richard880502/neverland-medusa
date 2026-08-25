/**
 * `~/Desktop/neverland-erp`（stockflow-erp）的整合 API client。這是內部
 * 系統對系統的呼叫，不像 ECPay 那種要給非技術同事在後台改的憑證，所以
 * 直接讀 `process.env`，不用 ECPay 那套 DB-backed runtime-config
 * （見 `src/modules/ecpay-payment/lib/runtime-config.ts` 的取捨說明）。
 *
 * 跟 `query-trade-info.ts` 同一種寫法：回傳 discriminated `{ok:true|false}`
 * 結果，不 throw——呼叫端（workflow）要能區分「ERP 說這個 SKU 不存在」
 * 這種業務錯誤跟「網路逾時」，兩者都不該被當成沒發生過，但處理方式不同
 * （前者要停下來等人補 SKU，後者單純排程重試就好）。
 */

const REQUEST_TIMEOUT_MS = 10_000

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

function getErpConfig(): { baseUrl: string; apiKey: string } | null {
  const baseUrl = process.env.ERP_API_BASE_URL
  const apiKey = process.env.ERP_API_KEY

  if (!baseUrl || !apiKey) {
    return null
  }

  return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey }
}

async function postToErp(
  path: string,
  body: unknown
): Promise<
  { ok: true; status: number; data: unknown } | { ok: false; reason: string }
> {
  const config = getErpConfig()

  if (!config) {
    return {
      ok: false,
      reason: "ERP_API_BASE_URL 或 ERP_API_KEY 未設定，無法呼叫 ERP",
    }
  }

  let response: Response
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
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
  payload: ErpOrderSyncPayload
): Promise<ErpOrderSyncResult> {
  const result = await postToErp("/api/integrations/medusa/orders", payload)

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
  items: ErpEnsureProductItem[]
): Promise<ErpEnsureProductsResult> {
  const result = await postToErp("/api/integrations/medusa/products", {
    items,
  })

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
