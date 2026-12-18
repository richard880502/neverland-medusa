/**
 * discord-webhook 的單元測試，全部以 mock fetch 執行，不連線。
 */

import {
  DISCORD_WEBHOOK_TIMEOUT_MS,
  isDiscordWebhookUrl,
  postDiscordWebhook,
} from "../discord-webhook"

const WEBHOOK_URL = "https://discord.com/api/webhooks/123/token"

describe("isDiscordWebhookUrl", () => {
  it.each([
    "https://discord.com/api/webhooks/123/token",
    "https://discordapp.com/api/webhooks/123/token",
    "https://ptb.discord.com/api/webhooks/123/token",
    "https://canary.discord.com/api/webhooks/123/token",
  ])("接受 %s", (url) => {
    expect(isDiscordWebhookUrl(url)).toBe(true)
  })

  it.each([
    "http://discord.com/api/webhooks/123/token",
    "https://discord.com.evil.example/api/webhooks/123/token",
    "https://example.com/api/webhooks/123/token",
    "https://discord.com/api/other/123/token",
    "https://discord.com/api/webhooks",
    "not a url",
  ])("拒絕 %s", (url) => {
    expect(isDiscordWebhookUrl(url)).toBe(false)
  })
})

describe("postDiscordWebhook", () => {
  it("timeout 常數是 10 秒", () => {
    expect(DISCORD_WEBHOOK_TIMEOUT_MS).toBe(10_000)
  })

  it("以 JSON POST 送出 payload，並關閉 mentions", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 204 })

    await postDiscordWebhook(
      WEBHOOK_URL,
      { content: "新訂單", embeds: [{ title: "測試" }] },
      fetchMock as unknown as typeof fetch
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(WEBHOOK_URL)
    expect(init.method).toBe("POST")
    expect(init.headers).toEqual({ "Content-Type": "application/json" })
    expect(JSON.parse(init.body)).toEqual({
      content: "新訂單",
      embeds: [{ title: "測試" }],
      allowed_mentions: { parse: [] },
    })
    expect(init.signal).toBeDefined()
  })

  it("非 2xx 時錯誤只包含狀態，不包含 Webhook 網址", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 429 })
    let thrown: unknown

    try {
      await postDiscordWebhook(
        WEBHOOK_URL,
        {},
        fetchMock as unknown as typeof fetch
      )
    } catch (error) {
      thrown = error
    }

    const message = thrown instanceof Error ? thrown.message : ""
    expect(message).toBe("Discord 回應 HTTP 429")
    expect(message).not.toContain(WEBHOOK_URL)
  })

  it("逾時與連線失敗各有自己的說明，且不包含 Webhook 網址", async () => {
    const timeout = Object.assign(new Error(`aborted ${WEBHOOK_URL}`), { name: "TimeoutError" })
    await expect(
      postDiscordWebhook(WEBHOOK_URL, {}, jest.fn().mockRejectedValue(timeout) as unknown as typeof fetch)
    ).rejects.toThrow("Discord 沒有在 10 秒內回應")

    const network = new TypeError(`fetch failed ${WEBHOOK_URL}`)
    const rejected = postDiscordWebhook(
      WEBHOOK_URL,
      {},
      jest.fn().mockRejectedValue(network) as unknown as typeof fetch
    )
    await expect(rejected).rejects.toThrow("連不上 Discord")
    await expect(rejected).rejects.not.toThrow(WEBHOOK_URL)
  })

  it("網址格式不對時不呼叫 fetch", async () => {
    const fetchMock = jest.fn()

    await expect(
      postDiscordWebhook(
        "https://example.com/api/webhooks/123/token",
        {},
        fetchMock as unknown as typeof fetch
      )
    ).rejects.toThrow("Discord Webhook 網址格式不對")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
