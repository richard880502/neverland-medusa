import { createHmac } from "node:crypto"

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { TEST_ENV } from "../helpers/env"
import { fakeResendApi } from "../helpers/fake-mail"
import { placeBankTransferOrder } from "../helpers/place-order"
import {
  createAdmin,
  httpSuite,
  seedStore,
  waitFor,
  waitUntilIdle,
  type Headers,
} from "../helpers/store"

const SECRET = TEST_ENV.RESEND_WEBHOOK_SECRET
const CUSTOMER_EMAIL = "customer-in-event@example.com"

// medusa-config.ts 在伺服器啟動時才讀環境變數，只有這個檔需要「已設定好」的寄信
for (const env of [TEST_ENV, process.env]) {
  env.RESEND_API_KEY = "test-key"
  env.NOTIFICATION_FROM_EMAIL = "shop@example.com"
}

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString()

const event = (type: string, emailId: string, createdAt = minutesAgo(0)) => ({
  type,
  created_at: createdAt,
  data: { email_id: emailId, to: [CUSTOMER_EMAIL], subject: "訂單確認" },
})

httpSuite(({ api, getContainer }) => {
  let admin: { headers: Headers }
  let orderId: string
  let notificationId: string
  let emailId: string

  beforeAll(async () => {
    const container = getContainer()
    const fixture = await seedStore(container)
    admin = await createAdmin(api, container)

    const resend = fakeResendApi()
    await resend.start(Number(new URL(TEST_ENV.RESEND_API_URL).port))
    try {
      orderId = (await placeBankTransferOrder(api, container, fixture)).id
      const [email] = await waitFor(
        () => emailsOf(),
        (emails) => emails[0]?.status === "success"
      )
      notificationId = email.id
      await waitUntilIdle(container)
    } finally {
      await resend.stop()
    }

    emailId = (
      await (container.resolve(Modules.NOTIFICATION) as any).retrieveNotification(
        notificationId
      )
    ).external_id
  })

  const emailsOf = async (): Promise<any[]> =>
    (
      await api.get(`/admin/orders/${orderId}/emails`, {
        headers: admin.headers,
      })
    ).data.emails

  const post = (
    body: unknown,
    { secret = SECRET, tamper = "" }: { secret?: string; tamper?: string } = {}
  ) => {
    const raw = JSON.stringify(body)
    const id = "msg_test"
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = createHmac(
      "sha256",
      Buffer.from(secret.replace("whsec_", ""), "base64")
    )
      .update(`${id}.${timestamp}.${raw}`)
      .digest("base64")

    return api.post("/hooks/resend", raw + tamper, {
      headers: {
        "content-type": "application/json",
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": `v1,${signature}`,
      },
      transformRequest: [(data: string) => data],
      validateStatus: () => true,
    })
  }

  const savedReports = async (): Promise<any[]> =>
    (
      await getContainer()
        .resolve(ContainerRegistrationKeys.PG_CONNECTION)
        .raw("select * from email_delivery_report")
    ).rows

  const alerts = async (): Promise<any[]> =>
    (await (
      getContainer().resolve(Modules.NOTIFICATION) as any
    ).listNotifications({
      channel: "feed",
      trigger_type: "email.undeliverable",
    })) as any[]

  it("信送達後訂單頁顯示已送達，不提醒店家", async () => {
    expect(await emailsOf()).toEqual([
      expect.objectContaining({ status: "success", delivery: null }),
    ])

    expect((await post(event("email.delivered", emailId))).status).toBe(200)

    expect(await emailsOf()).toEqual([
      expect.objectContaining({ status: "success", delivery: "delivered" }),
    ])
    expect(await alerts()).toHaveLength(0)
  })

  it.each(["bounced", "suppressed", "failed"])(
    "%s：訂單頁顯示結果，Resend 重送也只提醒店家一次",
    async (status) => {
      const body = event(`email.${status}`, emailId)
      expect((await post(body)).status).toBe(200)
      expect((await post(body)).status).toBe(200)

      expect((await emailsOf())[0].delivery).toBe(status)

      const [order] = (
        await getContainer()
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "order",
            fields: ["metadata"],
            filters: { id: orderId },
          })
      ).data as any[]
      const found = await alerts()
      expect(found).toHaveLength(1)
      expect(found[0]).toMatchObject({
        resource_type: "order",
        resource_id: orderId,
      })
      expect(found[0].data.description).toContain(order.metadata.order_code)
    }
  )

  it("不保存事件裡的客人 Email 和主旨", async () => {
    await post(event("email.bounced", emailId))

    const stored = JSON.stringify([await savedReports(), await alerts()])
    expect(stored).not.toContain(CUSTOMER_EMAIL)
    expect(stored).not.toContain("訂單確認")
  })

  it("晚到的舊事件不會蓋掉比較新的結果", async () => {
    await post(event("email.complained", emailId, minutesAgo(1)))
    expect(
      (await post(event("email.delivered", emailId, minutesAgo(5)))).status
    ).toBe(200)

    expect((await emailsOf())[0].delivery).toBe("complained")
    expect(await savedReports()).toHaveLength(1)
  })

  it("通知比信件編號早到時請 Resend 重送，重送時就會提醒店家", async () => {
    const setEmailId = (value: string | null) =>
      getContainer()
        .resolve(ContainerRegistrationKeys.PG_CONNECTION)
        .raw("update notification set external_id = ? where id = ?", [
          value,
          notificationId,
        ])
    const body = event("email.suppressed", emailId)

    await setEmailId(null)
    expect((await post(body)).status).toBe(503)
    expect(await alerts()).toHaveLength(0)

    await setEmailId(emailId)
    expect((await post(body)).status).toBe(200)
    expect(await alerts()).toHaveLength(1)
  })

  it("別的系統寄的信：不一直要求重送，也不提醒店家", async () => {
    expect((await post(event("email.delivered", "re_other"))).status).toBe(200)
    expect(
      (await post(event("email.bounced", "re_other2", minutesAgo(5)))).status
    ).toBe(200)
    expect(await alerts()).toHaveLength(0)
  })

  it("沒在用的事件回 200 但不存", async () => {
    expect((await post(event("email.opened", emailId))).status).toBe(200)
    expect(await savedReports()).toHaveLength(0)
  })

  it("簽章不對、內容被改過、沒有簽章都擋掉，什麼都不存", async () => {
    const body = event("email.bounced", emailId)

    expect((await post(body, { secret: "whsec_d3Jvbmc=" })).status).toBe(401)
    expect((await post(body, { tamper: " " })).status).toBe(401)
    expect(
      (
        await api.post("/hooks/resend", body, { validateStatus: () => true })
      ).status
    ).toBe(401)
    expect(await savedReports()).toHaveLength(0)
  })

  it("沒設定密鑰時回 503，不會當成驗過", async () => {
    delete process.env.RESEND_WEBHOOK_SECRET
    try {
      expect((await post(event("email.bounced", emailId))).status).toBe(503)
    } finally {
      process.env.RESEND_WEBHOOK_SECRET = SECRET
    }
    expect(await savedReports()).toHaveLength(0)
  })
})
