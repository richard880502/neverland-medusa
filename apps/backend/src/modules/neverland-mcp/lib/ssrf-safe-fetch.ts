import { randomUUID } from "node:crypto"
import dns from "node:dns"

import ipaddr from "ipaddr.js"
import { Agent, fetch as undiciFetch } from "undici"

/**
 * `attach_product_media` 第一次讓伺服器主動去 fetch 一個攻擊者可控的
 * 網址（Agent 給的，可能是惡意使用者透過 Agent 注入的）——這是 SSRF
 * 風險，issue #1 第 7、15 節都明確要求防護。
 *
 * 市面上找不到能直接掛在 Node 內建 fetch()（底層是 undici）上的現成
 * SSRF 防護套件：`request-filtering-agent`／`ssrf-req-filter` 都只掛得上
 * 舊式 http.Agent，undici 自己的 SSRF 防護 issue（nodejs/undici#2019）
 * 到現在還沒關。所以這裡直接接 undici 的 `Agent({connect:{lookup}})`
 * 這個 hook：`lookup` 是 Node 真正建立 TCP 連線前那一刻才呼叫的函式，
 * 驗證的位址跟實際連線的位址是同一個，不是「先查一次 DNS 再連」那種
 * 會被 DNS rebinding 繞過的做法。
 *
 * IP 分類用 ipaddr.js（`request-filtering-agent` 自己也依賴這個）的
 * `.range()`，只允許 `"unicast"`（deny-by-default，不是自己列黑名單）——
 * 這一個判斷就同時擋掉 loopback、link-local（含 AWS/GCP/Azure/
 * DigitalOcean 的 metadata 網段 169.254.0.0/16）、private、
 * carrier-grade NAT（100.64.0.0/10，Alibaba Cloud 的 metadata 網段也在
 * 這裡）、multicast、reserved，以及 IPv4-mapped IPv6
 * （`::ffff:127.0.0.1` 這種常見繞過手法——ipaddr.js 把這個分類成獨立的
 * `ipv4Mapped`，不是 `unicast`，不用額外處理）。
 *
 * Redirect 手動處理，不用 `redirect:"follow"`：讀過 undici 原始碼確認
 * 同一個 dispatcher 會沿用到每一跳、hook 一定會跑，手動處理不是因為
 * 自動機制不安全，是為了讓「每一跳都被檢查」這件事在自己的程式碼裡是
 * 明確、可測試、可記 log 的——2026 年幾個真實 SSRF CVE（Budibase、
 * crewAI）出包的原因都不是 redirect 繞過 hook，而是程式裡另外有一條
 * 沒經過驗證的請求路徑，所以「明確、單一路徑」比「相信自動機制」更
 * 重要。
 */

export const MAX_REDIRECTS = 5
export const FETCH_TIMEOUT_MS = 10_000
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

export type AllowedImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif"

const MAGIC_BYTES: Array<{ mime: AllowedImageMime; bytes: number[] }> = [
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
]

/**
 * 只認檔案內容本身的 magic bytes，不信任遠端伺服器回的 Content-Type
 * header——那是對方講的，不是我們驗證出來的。刻意排除 SVG：SVG 可以
 * 內嵌 `<script>`，從自己的網域重新輸出時是已知的 stored XSS 風險，
 * 這個功能只認點陣圖。WebP 額外檢查 RIFF....WEBP 這個固定格式。
 */
export function detectImageMimeFromMagicBytes(
  buffer: Uint8Array
): AllowedImageMime | null {
  for (const { mime, bytes } of MAGIC_BYTES) {
    if (buffer.length >= bytes.length && bytes.every((b, i) => buffer[i] === b)) {
      return mime
    }
  }

  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp"
  }

  return null
}

const MIME_EXTENSIONS: Record<AllowedImageMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
}

export function generateSafeImageFilename(mime: AllowedImageMime): string {
  return `${randomUUID()}.${MIME_EXTENSIONS[mime]}`
}

export function isAllowedImageUrl(
  url: string
): { ok: true; parsed: URL } | { ok: false; reason: string } {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, reason: `不是合法的網址：${url}` }
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: `只接受 http/https 網址：${url}` }
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: `網址不能內嵌帳號密碼：${url}` }
  }

  // hostname 本身就是一個 IP 字面值時（例如 http://169.254.169.254/...
  // 或 http://[::1]/...），Node 的 net.connect() 不會呼叫 lookup 做 DNS
  // 解析——實測確認：safeLookup 完全不會被觸發，等於整套 SSRF 防護被
  // 繞過。這裡一定要在真正發出請求之前，對 hostname 是 IP 字面值的情況
  // 額外做一次同樣的分類檢查，且每一跳 redirect 都要重新走這個函式
  // （呼叫端在每一跳都會呼叫 isAllowedImageUrl，所以放在這裡就自動涵蓋
  // 到所有 redirect 目標）。
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "")
  if (ipaddr.isValid(hostname) && !isSafeRange(classifyAddress(hostname))) {
    return {
      ok: false,
      reason: `拒絕存取內部/私有網段位址：${hostname}（${classifyAddress(hostname)}）`,
    }
  }

  return { ok: true, parsed }
}

/**
 * 對 ipaddr.js 分類結果的一層薄包裝，方便 unit test，也讓「只允許
 * unicast」這個規則有一個好懂的名字。
 */
export function classifyAddress(address: string): string {
  try {
    return ipaddr.parse(address).range()
  } catch {
    return "unparseable"
  }
}

function isSafeRange(range: string): boolean {
  return range === "unicast"
}

function blockedAddressError(hostname: string, address: string): Error {
  return new Error(
    `拒絕存取內部/私有網段位址：${hostname} → ${address}（${classifyAddress(address)}）`
  )
}

/**
 * Node 的 net.connect() 在 autoSelectFamily（Happy Eyeballs，現代 Node
 * 預設開啟）生效時，會用 `{all: true}` 呼叫 lookup，這時 callback 的
 * 形狀從 `(err, address, family)` 變成 `(err, addresses[])`——一開始只
 * 處理單一位址的形狀，漏了這個分支會導致每次連線都被誤判成「無法解析」
 * 直接擋掉（fail closed，不是安全漏洞，但功能會壞：所有圖片網址不管
 * 安不安全都會下載失敗）。這裡兩種形狀都要驗證每一個位址。
 */
const safeLookup: import("node:net").LookupFunction = (
  hostname,
  options,
  callback
) => {
  if (options.all) {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) {
        callback(err, "", 0)
        return
      }

      const unsafe = addresses.find(
        (candidate) => !isSafeRange(classifyAddress(candidate.address))
      )
      if (unsafe) {
        callback(blockedAddressError(hostname, unsafe.address), "", 0)
        return
      }

      callback(null, addresses)
    })
    return
  }

  dns.lookup(hostname, { ...options, all: false }, (err, address, family) => {
    if (err) {
      callback(err, "", 0)
      return
    }

    if (!isSafeRange(classifyAddress(address))) {
      callback(blockedAddressError(hostname, address), "", 0)
      return
    }

    callback(null, address, family)
  })
}

const ssrfSafeAgent = new Agent({ connect: { lookup: safeLookup } })

export type FetchImageResult = {
  ok: true
  buffer: Buffer
  mime: AllowedImageMime
  filename: string
}

export type FetchImageError = { ok: false; reason: string }

/**
 * 安全下載一張圖片：SSRF 防護（見檔頭說明）＋逾時＋邊下載邊累計位元數
 * 上限（不能只看 Content-Length，那個 header 可以造假或不存在）＋
 * magic-byte 格式驗證。回傳的 buffer 是驗證過的圖片內容，交給呼叫端
 * 上傳進 uploadFilesWorkflow。
 */
export async function fetchImageSafely(
  startUrl: string
): Promise<FetchImageResult | FetchImageError> {
  let current = isAllowedImageUrl(startUrl)
  if (!current.ok) {
    return { ok: false, reason: current.reason }
  }
  let url = current.parsed

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Awaited<ReturnType<typeof undiciFetch>>
    try {
      res = await undiciFetch(url, {
        dispatcher: ssrfSafeAgent,
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
    } catch (error) {
      // undici 的 fetch() 把底層 connector（包含 safeLookup 擋下來的
      // 錯誤）一律包成一個泛用的 "fetch failed" TypeError，真正的原因在
      // `error.cause`——不往下挖的話，SSRF 被擋下來、DNS 解析失敗、單純
      // 連線逾時看起來會是同一句無意義的訊息。
      const errorCause =
        error instanceof Error
          ? (error as { cause?: unknown }).cause
          : undefined
      const cause = errorCause instanceof Error ? errorCause : error
      return {
        ok: false,
        reason: `下載圖片失敗：${cause instanceof Error ? cause.message : String(cause)}`,
      }
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location")
      if (!location) {
        return { ok: false, reason: "收到轉址回應但沒有 Location header" }
      }

      let nextUrl: URL
      try {
        nextUrl = new URL(location, url)
      } catch {
        return { ok: false, reason: `轉址目標不是合法的網址：${location}` }
      }

      const checked = isAllowedImageUrl(nextUrl.toString())
      if (!checked.ok) {
        return { ok: false, reason: checked.reason }
      }
      url = checked.parsed
      continue
    }

    if (!res.ok) {
      return { ok: false, reason: `下載圖片失敗，狀態碼 ${res.status}` }
    }

    const contentLength = res.headers.get("content-length")
    if (contentLength && Number(contentLength) > MAX_IMAGE_BYTES) {
      return { ok: false, reason: `圖片超過大小上限（${MAX_IMAGE_BYTES} bytes）` }
    }

    if (!res.body) {
      return { ok: false, reason: "回應沒有內容" }
    }

    const chunks: Uint8Array[] = []
    let total = 0
    const reader = res.body.getReader()

    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        total += value.byteLength
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel()
          return { ok: false, reason: `圖片超過大小上限（${MAX_IMAGE_BYTES} bytes）` }
        }
        chunks.push(value)
      }
    } catch (error) {
      return {
        ok: false,
        reason: `下載圖片時發生錯誤：${error instanceof Error ? error.message : String(error)}`,
      }
    }

    const buffer = Buffer.concat(chunks)
    const mime = detectImageMimeFromMagicBytes(buffer)
    if (!mime) {
      return { ok: false, reason: "不是支援的圖片格式（只接受 PNG／JPEG／WebP／GIF）" }
    }

    return { ok: true, buffer, mime, filename: generateSafeImageFilename(mime) }
  }

  return { ok: false, reason: "轉址次數過多" }
}
