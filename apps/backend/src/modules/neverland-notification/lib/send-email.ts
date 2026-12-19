/**
 * 把一封信交給 Resend 或一般 SMTP。
 *
 * 不用 `resend` 套件：它把「連不上」和「送出後沒等到回應」都變成同一個
 * "Unable to fetch data"，而這裡必須分得出來——
 *
 * - 連不上：信確定沒送出去，立刻改走 Resend 的 SMTP（埠 2465，跟 API 是不同
 *   的主機，2026-12-16 主機網路異常時 API 全斷、這條仍然通）。
 * - 送出後沒回應：信可能已經寄了，換路可能讓客人收到兩封，所以只回報失敗，
 *   由補寄排程用同一個 idempotency key 再試，Resend 會認出是同一封。
 *
 * 編號已用過但內容不同 = Resend 先前已收下這封信，記成已寄出，不再補寄；
 * 同一編號還在處理中則仍算失敗、之後再補寄。
 */

import { MedusaError } from "@medusajs/framework/utils"
import nodemailer from "nodemailer"
import { Agent, request } from "undici"

export const RESEND_API_URL = "https://api.resend.com"
export const RESEND_SMTP_URL = "smtps://smtp.resend.com:2465"

const API_CONNECT_TIMEOUT_MS = 4_000
const API_RESPONSE_TIMEOUT_MS = 15_000
export const SMTP_TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 15_000,
}

// 編號已用過但內容不同時，API 回傳的錯誤名稱
const ALREADY_SENT_API_ERROR = "invalid_idempotent_request"
// SMTP 回覆中表示編號已用過的關鍵字
const ALREADY_SENT_SMTP_PATTERN = /idempotency key has been used/i

export type OutgoingEmail = {
  from: string
  to: string
  subject: string
  html: string
  replyTo?: string
  /** 同一封信重寄時要一樣，Resend 靠它認出重複（保留 24 小時） */
  idempotencyKey?: string
}

export type ResendConfig = {
  apiKey: string
  apiUrl?: string
  smtpUrl?: string
}

const NOT_CONNECTED_CODES = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
])

/** 只有確定連線沒建立時才回 true；分不出來就當作可能已送出 */
export function isNotConnected(error: unknown): boolean {
  const { code, syscall, errors } = (error ?? {}) as {
    code?: string
    syscall?: string
    errors?: unknown[]
  }

  // 主機有多個 IP 時，Node 會把每個 IP 的連線錯誤包成一個 AggregateError
  if (errors?.length) {
    return errors.every(isNotConnected)
  }

  return (
    NOT_CONNECTED_CODES.has(code ?? "") ||
    (code === "ETIMEDOUT" && syscall === "connect")
  )
}

const messageOf = (error: unknown): string => {
  const { message, code } = (error ?? {}) as { message?: string; code?: string }
  return message || code || String(error)
}

function isAlreadySentApiResponse(
  idempotencyKey: string | undefined,
  statusCode: number,
  result: { name?: string }
): boolean {
  return (
    Boolean(idempotencyKey) &&
    statusCode === 409 &&
    result.name === ALREADY_SENT_API_ERROR
  )
}

function isAlreadySentSmtpError(
  idempotencyKey: string | undefined,
  error: unknown
): boolean {
  if (!idempotencyKey) {
    return false
  }

  const { responseCode, response, message } = (error ?? {}) as {
    responseCode?: number
    response?: string
    message?: string
  }

  return (
    responseCode === 550 &&
    (ALREADY_SENT_SMTP_PATTERN.test(response ?? "") ||
      ALREADY_SENT_SMTP_PATTERN.test(message ?? ""))
  )
}

async function sendViaApi(
  email: OutgoingEmail,
  { apiKey, apiUrl = RESEND_API_URL }: ResendConfig
): Promise<string | undefined> {
  // 信很少，每封都用新連線，避免拿到已經被對方關掉的舊連線
  const agent = new Agent({
    pipelining: 0,
    connect: { timeout: API_CONNECT_TIMEOUT_MS },
    headersTimeout: API_RESPONSE_TIMEOUT_MS,
    bodyTimeout: API_RESPONSE_TIMEOUT_MS,
  })

  try {
    const { statusCode, body } = await request(`${apiUrl}/emails`, {
      method: "POST",
      dispatcher: agent,
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        ...(email.idempotencyKey
          ? { "idempotency-key": email.idempotencyKey }
          : {}),
      },
      body: JSON.stringify({
        from: email.from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      }),
    })

    const text = await body.text()
    let result: { id?: string; message?: string; name?: string } = {}
    try {
      result = JSON.parse(text)
    } catch {
      // 中間的代理出錯時會回 HTML，下面用狀態碼回報就夠了
    }

    if (isAlreadySentApiResponse(email.idempotencyKey, statusCode, result)) {
      return undefined
    }

    if (statusCode < 200 || statusCode >= 300) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Resend 回應 ${statusCode}${result.message ? `：${result.message}` : ""}`
      )
    }

    return result.id
  } finally {
    void agent.destroy()
  }
}

async function sendViaResendSmtp(
  email: OutgoingEmail,
  { apiKey, smtpUrl = RESEND_SMTP_URL }: ResendConfig
): Promise<string | undefined> {
  const { protocol, hostname, port } = new URL(smtpUrl)
  const transporter = nodemailer.createTransport({
    host: hostname,
    port: Number(port),
    secure: protocol === "smtps:",
    auth: { user: "resend", pass: apiKey },
    ...SMTP_TIMEOUTS,
  })

  try {
    const info = await transporter.sendMail({
      from: email.from,
      to: email.to,
      subject: email.subject,
      html: email.html,
      ...(email.replyTo ? { replyTo: email.replyTo } : {}),
      ...(email.idempotencyKey
        ? { headers: { "Resend-Idempotency-Key": email.idempotencyKey } }
        : {}),
    })

    // Resend 的回應是 "250 <信件代號>"，跟 API 回傳的是同一種代號
    return info.response?.match(/^250 (\S+)$/)?.[1] ?? info.messageId
  } catch (error) {
    if (isAlreadySentSmtpError(email.idempotencyKey, error)) {
      return undefined
    }
    throw error
  }
}

/** 失敗時一律丟出錯誤，讓 Medusa 把這封信記成 failure */
export async function sendWithResend(
  email: OutgoingEmail,
  config: ResendConfig,
  onFallback: (reason: string) => void
): Promise<{ id?: string }> {
  try {
    return { id: await sendViaApi(email, config) }
  } catch (apiError) {
    if (!isNotConnected(apiError)) {
      throw apiError
    }

    onFallback(messageOf(apiError))

    try {
      return { id: await sendViaResendSmtp(email, config) }
    } catch (smtpError) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `API 連不上（${messageOf(apiError)}），SMTP 也失敗（${messageOf(smtpError)}）`
      )
    }
  }
}
