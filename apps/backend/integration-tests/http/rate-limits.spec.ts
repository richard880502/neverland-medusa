import { httpSuite, seedStore, type Headers, type StoreFixture } from "../helpers/store"

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
  })

  const send = async (
    method: string,
    url: string,
    headers: Headers = {}
  ): Promise<number> => {
    const response = await api.request({
      method,
      url,
      data: method === "POST" ? {} : undefined,
      headers: { ...fixture.storeHeaders, ...headers },
      validateStatus: () => true,
      maxRedirects: 0,
    })

    return response.status
  }

  const sendMany = async (
    times: number,
    method: string,
    url: string,
    headers: Headers = {}
  ): Promise<number[]> => {
    const statuses: number[] = []
    for (let index = 0; index < times; index++) {
      statuses.push(await send(method, url, headers))
    }

    return statuses
  }

  it.each([
    ["POST", "/mcp", 60],
    ["GET", "/oauth/authorize", 30],
    ["POST", "/oauth/token", 30],
    ["POST", "/oauth/register", 30],
    ["POST", "/oauth/revoke", 30],
    ["POST", "/store/order-transfer/lookup", 20],
    ["POST", "/store/order-status/lookup", 20],
    ["POST", "/store/coupon-wallet/claim", 10],
  ])("%s %s 每分鐘最多 %i 次", async (method, url, limit) => {
    expect(await sendMany(limit, method, url)).not.toContain(429)
    expect(await send(method, url)).toBe(429)
  })

  it("四個 OAuth 端點共用同一個額度", async () => {
    await sendMany(10, "POST", "/oauth/token")
    await sendMany(10, "POST", "/oauth/register")
    expect(await sendMany(10, "POST", "/oauth/revoke")).not.toContain(429)
    expect(await send("GET", "/oauth/authorize")).toBe(429)
  })

  const LOOKUP = "/store/order-status/lookup"

  it("訂單查詢和訂單認領分開計數", async () => {
    await sendMany(21, "POST", LOOKUP)
    expect(await send("POST", "/store/order-transfer/lookup")).toBe(200)
  })

  it("不同訪客分開計數，偽造轉送標頭也躲不掉", async () => {
    await sendMany(20, "POST", LOOKUP, { "x-forwarded-for": "203.0.113.1" })

    expect(
      await send("POST", LOOKUP, { "x-forwarded-for": "203.0.113.2" })
    ).toBe(200)
    expect(
      await send("POST", LOOKUP, { "x-forwarded-for": "1.2.3.4, 203.0.113.1" })
    ).toBe(429)
    expect(
      await send("POST", LOOKUP, {
        "x-forwarded-for": "203.0.113.1",
        "cf-connecting-ip": "9.9.9.9",
      })
    ).toBe(429)
  })

  it("經過 Cloudflare 時用真正的訪客 IP 計數", async () => {
    const viaCloudflare = (visitor: string) => ({
      "x-forwarded-for": "173.245.48.10",
      "cf-connecting-ip": visitor,
    })
    await sendMany(20, "POST", LOOKUP, viaCloudflare("198.51.100.1"))

    expect(await send("POST", LOOKUP, viaCloudflare("198.51.100.1"))).toBe(429)
    expect(await send("POST", LOOKUP, viaCloudflare("198.51.100.2"))).toBe(200)
  })
})
