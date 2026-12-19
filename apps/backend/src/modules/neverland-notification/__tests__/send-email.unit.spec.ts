import { fakeResendApi, fakeSmtp } from "../../../../integration-tests/helpers/fake-mail"
import { isNotConnected, sendWithResend } from "../lib/send-email"

const CLOSED = "127.0.0.1:1"
const email = {
  from: '"Neverland" <shop@example.com>',
  to: "customer@example.com",
  subject: "訂單確認",
  html: "<p>謝謝</p>",
  idempotencyKey: "order-placed:order_1",
}

describe("sendWithResend", () => {
  const api = fakeResendApi()
  const smtp = fakeSmtp()
  const onFallback = jest.fn()
  let apiUrl: string
  let smtpUrl: string

  beforeAll(async () => {
    apiUrl = `http://127.0.0.1:${await api.start()}`
    smtpUrl = `smtp://127.0.0.1:${await smtp.start()}`
  })

  afterAll(() => Promise.all([api.stop(), smtp.stop()]))

  beforeEach(() => {
    api.calls.length = 0
    smtp.messages.length = 0
    api.state.mode = "ok"
    smtp.state.mode = "ok"
    onFallback.mockReset()
  })

  const send = (overrides = {}) =>
    sendWithResend(
      email,
      { apiKey: "test", apiUrl, smtpUrl, ...overrides },
      onFallback
    )

  it("API 正常時只走 API，並帶上防重複編號", async () => {
    await expect(send()).resolves.toEqual({ id: "re_1" })
    expect(api.calls).toEqual([
      {
        key: email.idempotencyKey,
        to: email.to,
        subject: email.subject,
        html: email.html,
      },
    ])
    expect(smtp.messages).toHaveLength(0)
    expect(onFallback).not.toHaveBeenCalled()
  })

  it("API 回應編號已用過時當作已寄出", async () => {
    api.state.mode = "duplicate"
    await expect(send()).resolves.toEqual({ id: undefined })
    expect(smtp.messages).toHaveLength(0)
    expect(onFallback).not.toHaveBeenCalled()
  })

  it("同一編號還在處理中時仍算失敗", async () => {
    api.state.mode = "in-progress"
    await expect(send()).rejects.toThrow("Resend 回應 409")
    expect(smtp.messages).toHaveLength(0)
  })

  it("連不上 API 時改走 SMTP，帶同一個編號", async () => {
    await expect(send({ apiUrl: `http://${CLOSED}` })).resolves.toEqual({
      id: "re_smtp_1",
    })
    expect(smtp.messages).toHaveLength(1)
    expect(smtp.messages[0]).toContain(
      `Resend-Idempotency-Key: ${email.idempotencyKey}`
    )
    expect(onFallback).toHaveBeenCalledTimes(1)
  })

  it("SMTP 回應編號已用過時當作已寄出", async () => {
    smtp.state.mode = "duplicate"
    await expect(
      send({ apiUrl: `http://${CLOSED}` })
    ).resolves.toEqual({ id: undefined })
    expect(smtp.messages).toHaveLength(1)
    expect(onFallback).toHaveBeenCalledTimes(1)
  })

  it("已經送出但沒收到回應時不換路，避免寄兩封", async () => {
    api.state.mode = "hang-up"
    await expect(send()).rejects.toThrow()
    expect(api.calls).toHaveLength(1)
    expect(smtp.messages).toHaveLength(0)
  })

  it("Resend 拒收時不換路，錯誤帶有原因", async () => {
    api.state.mode = "reject"
    await expect(send()).rejects.toThrow("Resend 回應 422：Invalid `to` field")
    expect(smtp.messages).toHaveLength(0)
  })

  it("兩條路都不通時丟出錯誤", async () => {
    await expect(
      send({ apiUrl: `http://${CLOSED}`, smtpUrl: `smtp://${CLOSED}` })
    ).rejects.toThrow("SMTP 也失敗")
  })
})

describe("isNotConnected", () => {
  it.each([
    [{ code: "UND_ERR_CONNECT_TIMEOUT" }, true],
    [{ code: "ENOTFOUND" }, true],
    [{ code: "ETIMEDOUT", syscall: "connect" }, true],
    [{ code: "ETIMEDOUT", syscall: "read" }, false],
    [{ code: "UND_ERR_HEADERS_TIMEOUT" }, false],
    [{ code: "ECONNRESET" }, false],
    [{ errors: [{ code: "ECONNREFUSED" }, { code: "ENETUNREACH" }] }, true],
    [{ errors: [{ code: "ECONNREFUSED" }, { code: "ECONNRESET" }] }, false],
    [undefined, false],
  ])("%j -> %s", (error, expected) => {
    expect(isNotConnected(error)).toBe(expected)
  })
})
