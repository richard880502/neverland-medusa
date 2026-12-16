import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { TEST_ENV } from "../helpers/env"
import { fakeResendApi, fakeSmtp } from "../helpers/fake-mail"
import { placeBankTransferOrder } from "../helpers/place-order"
import {
  createAdmin,
  httpSuite,
  seedStore,
  waitFor,
  waitUntilIdle,
  type Headers,
  type StoreFixture,
} from "../helpers/store"
import { retryFailedEmailsWorkflow } from "../../src/workflows/retry-failed-emails"
import { sendOrderConfirmationWorkflow } from "../../src/workflows/send-order-confirmation"

const API_PORT = Number(new URL(TEST_ENV.RESEND_API_URL).port)
const SMTP_PORT = Number(new URL(TEST_ENV.RESEND_SMTP_URL).port)

// medusa-config.ts 在伺服器啟動時才讀環境變數，只有這個檔需要「已設定好」的寄信
for (const env of [TEST_ENV, process.env]) {
  env.RESEND_API_KEY = "test-key"
  env.NOTIFICATION_FROM_EMAIL = "shop@example.com"
}

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { headers: Headers }
  let resend: ReturnType<typeof fakeResendApi>
  let smtp: ReturnType<typeof fakeSmtp>

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
  })

  beforeEach(() => {
    resend = fakeResendApi()
    smtp = fakeSmtp()
  })

  const notifications = () => getContainer().resolve(Modules.NOTIFICATION) as any

  const emailsOf = async (orderId: string): Promise<any[]> =>
    (
      await api.get(`/admin/orders/${orderId}/emails`, {
        headers: admin.headers,
      })
    ).data.emails

  const placeOrder = async () => {
    const { id } = await placeBankTransferOrder(api, getContainer(), fixture)
    const [email] = await waitFor(
      () => emailsOf(id),
      (emails) => emails.length > 0 && emails[0].status !== "pending"
    )
    await waitUntilIdle(getContainer())
    return { orderId: id, email }
  }

  const age = (id: string, createdMinutes: number, attemptedMinutes: number) =>
    getContainer()
      .resolve(ContainerRegistrationKeys.PG_CONNECTION)
      .raw(
        `update notification
         set created_at = now() - ? * interval '1 minute',
             updated_at = now() - ? * interval '1 minute'
         where id = ?`,
        [createdMinutes, attemptedMinutes, id]
      )

  const retry = async () =>
    (await retryFailedEmailsWorkflow(getContainer()).run()).result

  const resendEmail = (orderId: string, emailId: string) =>
    api.post(
      `/admin/orders/${orderId}/emails/${emailId}/resend`,
      {},
      { headers: admin.headers, validateStatus: () => true }
    )

  it("連不上 Resend API 時，信改從 SMTP 寄出", async () => {
    await smtp.start(SMTP_PORT)
    try {
      const { email } = await placeOrder()
      expect(email).toMatchObject({ status: "success", template: "order-placed" })
      expect(smtp.messages).toHaveLength(1)
    } finally {
      await smtp.stop()
    }
  })

  it("全部斷線時訂單照常成立，恢復後補寄同一封，之後不再重寄", async () => {
    const { orderId, email } = await placeOrder()
    expect(email.status).toBe("failure")

    // 剛失敗的信要等下一輪，不會馬上重試
    expect(await retry()).toEqual({ retried: 0, sent: 0, failed: 0 })

    await resend.start(API_PORT)
    try {
      await age(email.id, 5, 5)
      expect(await retry()).toEqual({ retried: 1, sent: 1, failed: 0 })
      expect(await emailsOf(orderId)).toEqual([
        expect.objectContaining({ id: email.id, status: "success" }),
      ])
      expect(resend.calls).toHaveLength(1)
      expect(resend.calls[0]).toMatchObject({
        key: `order-placed:${orderId}`,
        subject: "訂單確認 - Neverland",
      })

      await age(email.id, 60, 60)
      expect(await retry()).toEqual({ retried: 0, sent: 0, failed: 0 })
      expect(resend.calls).toHaveLength(1)
    } finally {
      await resend.stop()
    }
  })

  it("補寄的內容和第一次寄的完全一樣", async () => {
    await resend.start(API_PORT)
    try {
      // 對方收了信但沒回應：我們記成失敗，下一輪用同一個編號再送
      resend.state.mode = "hang-up"
      const { email } = await placeOrder()
      expect(email.status).toBe("failure")

      resend.state.mode = "ok"
      await age(email.id, 5, 5)
      await retry()

      expect(resend.calls).toHaveLength(2)
      expect(resend.calls[1]).toEqual(resend.calls[0])
    } finally {
      await resend.stop()
    }
  })

  it("補寄又失敗會記下時間，30 分鐘後提醒店家，而且只提醒一次", async () => {
    const { orderId, email } = await placeOrder()
    const alerts = () =>
      notifications().listNotifications({ trigger_type: "email.failed" })

    await age(email.id, 10, 5)
    expect(await retry()).toEqual({ retried: 1, sent: 0, failed: 1 })
    expect(await alerts()).toHaveLength(0)
    // 剛試過，間隔從這次重新算
    expect(await retry()).toEqual({ retried: 0, sent: 0, failed: 0 })

    for (const minutes of [31, 40]) {
      await age(email.id, minutes, 5)
      await retry()
    }

    const sent = await alerts()
    expect(sent).toHaveLength(1)
    expect(sent[0].resource_id).toBe(orderId)
    expect(JSON.stringify(sent[0].data)).not.toContain("@")
  })

  it("寄到一半伺服器停掉的信也會補寄", async () => {
    const { email } = await placeOrder()
    await resend.start(API_PORT)
    try {
      await notifications().updateNotifications([
        { id: email.id, status: "pending" },
      ])
      await age(email.id, 11, 11)
      expect(await retry()).toEqual({ retried: 1, sent: 1, failed: 0 })
    } finally {
      await resend.stop()
    }
  })

  it("超過 24 小時和沒有編號的舊信不會補寄", async () => {
    const { email } = await placeOrder()
    await notifications()
      .createNotifications({
        to: "old@example.com",
        channel: "email",
        template: "order-placed",
        data: {},
      })
      .catch(() => undefined)

    await age(email.id, 24 * 60 + 1, 60)
    expect(await retry()).toEqual({ retried: 0, sent: 0, failed: 0 })
  })

  it("同一封信被觸發兩次只寄一次", async () => {
    await resend.start(API_PORT)
    try {
      const { orderId } = await placeOrder()
      await sendOrderConfirmationWorkflow(getContainer()).run({
        input: { id: orderId },
      })
      expect(resend.calls).toHaveLength(1)
    } finally {
      await resend.stop()
    }
  })

  it("後台重寄：失敗的更新原紀錄，成功的另寄一封", async () => {
    const { orderId, email } = await placeOrder()

    expect((await resendEmail(orderId, email.id)).data).toEqual({
      status: "failure",
    })

    await resend.start(API_PORT)
    try {
      expect((await resendEmail(orderId, email.id)).data).toEqual({
        status: "success",
      })
      expect(await emailsOf(orderId)).toHaveLength(1)

      await resendEmail(orderId, email.id)
      const emails = await emailsOf(orderId)
      expect(emails.map((row) => row.is_resend)).toEqual([true, false])
      expect(resend.calls).toHaveLength(2)
      expect(resend.calls[1].key).not.toBe(resend.calls[0].key)
      // 信件內容不能出現在列表裡
      expect(Object.keys(emails[0])).not.toContain("data")
    } finally {
      await resend.stop()
    }
  })

  it("不能用別張訂單的網址重寄", async () => {
    const { email } = await placeOrder()
    expect((await resendEmail("order_other", email.id)).status).toBe(404)
  })
})
