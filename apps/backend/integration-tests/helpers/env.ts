export const TEST_ENV: Record<string, string> = {
  JWT_SECRET: "test-jwt",
  COOKIE_SECRET: "test-cookie",
  ADMIN_CORS: "http://localhost:9000",
  AUTH_CORS: "http://localhost:9000,http://localhost:8000",
  STORE_CORS: "http://localhost:8000",
  MEDUSA_BACKEND_URL: "http://localhost:9000",
  DISABLE_MEDUSA_ADMIN: "true",
  REDIS_URL: process.env.TEST_REDIS_URL ?? "redis://localhost:6379/9",
  ALLOW_TEST_PAYMENT: "false",
  ERP_NOTIFY_SECRET: "test-erp-secret",
  RESEND_WEBHOOK_SECRET: "whsec_dGVzdC1yZXNlbmQtc2VjcmV0",
  // 以下 ECPay 參數是官方文件公開的共用測試驗證值，不是正式金流資料
  ECPAY_MERCHANT_ID: "3002607",
  ECPAY_HASH_KEY: "pwFHCqoQZGmho4w6",
  ECPAY_HASH_IV: "EkRm7iFT261dpevs",
  ECPAY_ENVIRONMENT: "stage",
  ECPAY_RETURN_URL: "http://localhost:9000/ecpay/callback",
  ECPAY_PAYMENT_INFO_URL: "http://localhost:9000/ecpay/callback",
  ECPAY_LOGISTICS_MERCHANT_ID: "2000933",
  ECPAY_LOGISTICS_HASH_KEY: "XBERn1YOvpM9nfZc",
  ECPAY_LOGISTICS_HASH_IV: "h1ONHk4P4yqbl5LK",
  ECPAY_LOGISTICS_ENVIRONMENT: "stage",
  ECPAY_LOGISTICS_SENDER_NAME: "測試寄件人",
  ECPAY_LOGISTICS_SENDER_CELLPHONE: "0912345678",
  ECPAY_LOGISTICS_NOTIFY_URL: "http://localhost:9000/ecpay/logistics/notify",
  // 留空，讓開發者自己的 .env 永遠無法真的寄信或打 ERP
  NOTIFICATION_PROVIDER: "",
  RESEND_API_KEY: "",
  // 指向本機，寄信測試才不會碰到真的 Resend
  RESEND_API_URL: "http://127.0.0.1:45871",
  RESEND_SMTP_URL: "smtp://127.0.0.1:45872",
  SMTP_HOST: "",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
  ADMIN_ORDER_ALERT_SMTP_HOST: "",
  ADMIN_ORDER_ALERT_SMTP_USER: "",
  ADMIN_ORDER_ALERT_SMTP_PASSWORD: "",
}

// medusa-config.ts 在 import 之後才求值，環境變數只能在這裡先設定
Object.assign(process.env, TEST_ENV)

export type OutgoingRequest = { url: string; method: string; body: string }

export const outgoingRequests: OutgoingRequest[] = []

const originalFetch = globalThis.fetch

let handler: ((request: OutgoingRequest) => Response | undefined) | null = null

export function stubOutgoing(
  next: ((request: OutgoingRequest) => Response | undefined) | null
): void {
  handler = next
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"]

function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.includes(new URL(url).hostname)
  } catch {
    return false
  }
}

function toText(body: unknown): string {
  if (body == null) {
    return ""
  }
  if (typeof body === "string") {
    return body
  }
  if (body instanceof URLSearchParams) {
    return body.toString()
  }
  if (body instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(body))
  }
  if (ArrayBuffer.isView(body)) {
    return new TextDecoder().decode(
      new Uint8Array(body.buffer as ArrayBuffer, body.byteOffset, body.byteLength)
    )
  }
  return String(body)
}

function resolveUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input
  }
  if (input instanceof URL) {
    return input.toString()
  }
  return input.url
}

// 只有本機位址放行，其他請求一律記錄後擋下，不會離開這台機器
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = resolveUrl(input)

  if (isLocalUrl(url)) {
    return originalFetch(input, init)
  }

  const request: OutgoingRequest = {
    url,
    method: (init?.method ?? "GET").toUpperCase(),
    body: toText(init?.body),
  }

  outgoingRequests.push(request)

  const response = handler ? handler(request) : undefined

  if (response) {
    return Promise.resolve(response)
  }

  return Promise.reject(new Error(`測試不可連外：${url}`))
}) as typeof fetch
