import {
  queryTradeInfo,
  type QueryTradeInfoOptions,
} from "../lib/query-trade-info"

const OPTIONS: QueryTradeInfoOptions = {
  merchantId: "3002607",
  hashKey: "hash-key",
  hashIv: "hash-iv",
  environment: "stage",
}

const fetchMock = jest.fn()
const realFetch = global.fetch

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
})

afterEach(() => {
  global.fetch = realFetch
})

const respond = (body: string, status = 200) => {
  fetchMock.mockResolvedValue(
    new Response(body, {
      status,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    })
  )
}

describe("queryTradeInfo：綠界給出明確答案", () => {
  it.each(["1", "0", "10200047", "10200095"])(
    "TradeStatus=%s 回 ok，並帶回該狀態",
    async (tradeStatus) => {
      respond(
        `MerchantTradeNo=A1&TradeNo=T1&TradeAmt=600&TradeStatus=${tradeStatus}`
      )

      const answer = await queryTradeInfo("A1", OPTIONS)

      expect(answer).toMatchObject({ ok: true, tradeStatus })
    }
  )

  it("值裡的 + 轉成空格", async () => {
    respond("MerchantTradeNo=A1&TradeStatus=1&PaymentDate=2026-12-15+12%3A00%3A00")

    const answer = await queryTradeInfo("A1", OPTIONS)

    expect(answer).toMatchObject({
      ok: true,
      raw: { PaymentDate: "2026-12-15 12:00:00" },
    })
  })

  it("跳脫序列壞掉時不拋錯，保留原值", async () => {
    respond("MerchantTradeNo=A1&TradeStatus=1&Memo=%E4%B8")

    const answer = await queryTradeInfo("A1", OPTIONS)

    expect(answer).toMatchObject({ ok: true, raw: { Memo: "%E4%B8" } })
  })
})

describe("queryTradeInfo：沒有明確答案，一律當沒查到", () => {
  it("10200084（時鐘不符）不算未付款", async () => {
    respond("MerchantTradeNo=A1&TradeStatus=10200084")

    expect(await queryTradeInfo("A1", OPTIONS)).toEqual({
      ok: false,
      reason: "綠界沒有給出明確結果：TradeStatus=10200084",
    })
  })

  it("回應裡沒有 TradeStatus", async () => {
    respond("MerchantTradeNo=A1&TradeAmt=600")

    expect(await queryTradeInfo("A1", OPTIONS)).toEqual({
      ok: false,
      reason: "綠界沒有給出明確結果：TradeStatus=",
    })
  })

  it("HTTP 500", async () => {
    respond("TradeStatus=10200073", 500)

    expect(await queryTradeInfo("A1", OPTIONS)).toEqual({
      ok: false,
      reason: "綠界回應非 2xx：HTTP 500",
    })
  })

  it("HTML 錯誤頁面", async () => {
    respond("<html><body>500 Internal Server Error</body></html>")

    expect((await queryTradeInfo("A1", OPTIONS)).ok).toBe(false)
  })

  it("fetch 被拒絕（連不上綠界）", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"))

    expect(await queryTradeInfo("A1", OPTIONS)).toEqual({
      ok: false,
      reason: "HTTP 請求失敗：ECONNREFUSED",
    })
  })
})
