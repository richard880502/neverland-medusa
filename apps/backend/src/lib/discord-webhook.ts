/**
 * Discord Webhook 的共用工具：只接受 Discord 的 HTTPS 網址，並禁止訊息觸發 mentions。
 */

export const DISCORD_WEBHOOK_TIMEOUT_MS = 10_000

export interface DiscordEmbedField {
  name: string
  value: string
  inline?: boolean
}

export interface DiscordEmbed {
  title: string
  url?: string
  description?: string
  color?: number
  fields?: DiscordEmbedField[]
  timestamp?: string
}

export interface DiscordWebhookPayload {
  content?: string
  embeds?: DiscordEmbed[]
}

const DISCORD_WEBHOOK_HOSTS = new Set<string>([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
])

/** 只接受 Discord 的 HTTPS Webhook 網址。 */
export function isDiscordWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return (
      parsed.protocol === "https:" &&
      DISCORD_WEBHOOK_HOSTS.has(parsed.hostname) &&
      parsed.pathname.startsWith("/api/webhooks/")
    )
  } catch {
    return false
  }
}

/**
 * 以 JSON POST 送出訊息，並設定 timeout；錯誤訊息不包含 Webhook 網址。
 */
export async function postDiscordWebhook(
  url: string,
  payload: DiscordWebhookPayload,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!isDiscordWebhookUrl(url)) {
    throw new Error("Discord Webhook 網址格式不對")
  }

  let response: Response
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(DISCORD_WEBHOOK_TIMEOUT_MS),
    })
  } catch (error) {
    // 只回報原因類型，不轉述原始錯誤：有些錯誤訊息會帶出網址。
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(`Discord 沒有在 ${DISCORD_WEBHOOK_TIMEOUT_MS / 1000} 秒內回應`)
    }
    throw new Error("連不上 Discord")
  }

  if (!response.ok) {
    throw new Error(`Discord 回應 HTTP ${response.status}`)
  }
}
