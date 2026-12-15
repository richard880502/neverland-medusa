import { createHmac } from "node:crypto"

import { Modules } from "@medusajs/framework/utils"

import { httpSuite, seedStore, waitFor } from "../helpers/store"
import { outgoingRequests, stubOutgoing } from "../helpers/env"

const HOOK_PATH = "/hooks/erp/changed"
const ERP_EVENT = "neverland.erp.changed"

function sign(body: unknown, timestamp: number | string, key: string): string {
  return createHmac("sha256", key)
    .update(`${timestamp}.${JSON.stringify(body)}`)
    .digest("hex")
}

function currentSecret(): string {
  return process.env.ERP_NOTIFY_SECRET ?? ""
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function settle(ms = 500): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// emit 的事件名稱在參數中的位置隨版本不同，兩種形式都讀
function eventNameOf(payload: unknown): string | undefined {
  if (typeof payload === "string") {
    return payload
  }

  const event = payload as { name?: string; event_name?: string } | undefined

  return event?.name ?? event?.event_name
}

function skusOf(payload: unknown): unknown {
  return (payload as { data?: { skus?: unknown } } | undefined)?.data?.skus
}

httpSuite(({ api, getContainer }) => {
  let emitSpy: jest.SpyInstance | undefined

  const erpEvents = (): unknown[] =>
    (emitSpy?.mock.calls ?? [])
      .map((call) => call[0])
      .filter((payload) => eventNameOf(payload) === ERP_EVENT)

  const postHook = async (
    body: unknown,
    options: {
      timestamp?: number | string
      signature?: string
      secret?: string
      omitHeaders?: boolean
    } = {}
  ) => {
    const timestamp = options.timestamp ?? nowSeconds()
    const headers: Record<string, string> = {
      "content-type": "application/json",
    }

    if (!options.omitHeaders) {
      headers["X-Neverland-Timestamp"] = String(timestamp)
      headers["X-Neverland-Signature"] =
        options.signature ??
        sign(body, timestamp, options.secret ?? currentSecret())
    }

    return api.post(HOOK_PATH, body, {
      headers,
      validateStatus: () => true,
    })
  }

  beforeAll(async () => {
    emitSpy = jest.spyOn(
      getContainer().resolve(Modules.EVENT_BUS) as any,
      "emit"
    )

    const fixture = await seedStore(getContainer())
    await createAdmin(api, getContainer())
    await registerCustomer(api, fixture, "erp-hook@example.com")
  })

  beforeEach(() => {
    emitSpy?.mockClear()
    stubOutgoing(null)
  })

  it("合法簽章成立時去重後只發一次事件", async () => {
    const response = await postHook({ skus: ["TEST-M", " TEST-M ", "OTHER"] })

    expect(response.status).toBe(202)
    expect(response.data).toEqual({ accepted: true, count: 2 })

    await waitFor(
      async () => erpEvents(),
      (events) => events.length > 0
    )
    await settle()

    const events = erpEvents()

    expect(events).toHaveLength(1)
    expect(skusOf(events[0])).toEqual(["TEST-M", "OTHER"])
    expect(outgoingRequests).toEqual([])
  })

  it("沒有簽章標頭就不收", async () => {
    const response = await postHook({ skus: ["TEST-M"] }, { omitHeaders: true })
    await settle()

    expect(response.status).toBe(401)
    expect(erpEvents()).toHaveLength(0)
  })

  it("用錯祕書的簽章不會成立", async () => {
    const response = await postHook(
      { skus: ["TEST-M"] },
      { secret: "wrong-secret" }
    )
    await settle()

    expect(response.status).toBe(401)
    expect(erpEvents()).toHaveLength(0)
  })

  it("簽章後被改過的內容不會成立", async () => {
    const timestamp = nowSeconds()
    const signature = sign({ skus: ["TEST-M"] }, timestamp, currentSecret())

    const response = await postHook(
      { skus: ["OTHER"] },
      { timestamp, signature }
    )
    await settle()

    expect(response.status).toBe(401)
    expect(erpEvents()).toHaveLength(0)
  })

  it("過期時間戳即使簽章正確也不收", async () => {
    const response = await postHook(
      { skus: ["TEST-M"] },
      { timestamp: nowSeconds() - 6 * 60 }
    )
    await settle()

    expect(response.status).toBe(401)
    expect(erpEvents()).toHaveLength(0)
  })

  it("未來時間戳即使簽章正確也不收", async () => {
    const response = await postHook(
      { skus: ["TEST-M"] },
      { timestamp: nowSeconds() + 6 * 60 }
    )
    await settle()

    expect(response.status).toBe(401)
    expect(erpEvents()).toHaveLength(0)
  })

  it("非數字時間戳一律拒收", async () => {
    const response = await postHook(
      { skus: ["TEST-M"] },
      { timestamp: "not-a-number" }
    )
    await settle()

    expect(response.status).toBe(401)
    expect(erpEvents()).toHaveLength(0)
  })

  it("skus 不是陣列時退回 400 且不發事件", async () => {
    const response = await postHook({ skus: "TEST-M" })
    await settle()

    expect(response.status).toBe(400)
    expect(erpEvents()).toHaveLength(0)
  })

  it("skus 有非字串時退回 400 且不發事件", async () => {
    const response = await postHook({ skus: ["TEST-M", 1] })
    await settle()

    expect(response.status).toBe(400)
    expect(erpEvents()).toHaveLength(0)
  })

  it("祕書為空時連空祕書簽章也拒收", async () => {
    const original = process.env.ERP_NOTIFY_SECRET
    process.env.ERP_NOTIFY_SECRET = ""

    try {
      const response = await postHook({ skus: ["TEST-M"] }, { secret: "" })
      await settle()

      expect(response.status).toBe(401)
      expect(erpEvents()).toHaveLength(0)
    } finally {
      process.env.ERP_NOTIFY_SECRET = original
    }
  })
})
