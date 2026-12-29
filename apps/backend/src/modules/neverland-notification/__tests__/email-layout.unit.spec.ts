import { render } from "@react-email/components"

import { adminResetPasswordEmail } from "../emails/admin-reset-password"
import { awaitPaymentEmail } from "../emails/await-payment"
import { orderPlacedEmail } from "../emails/order-placed"
import { orderShippedEmail } from "../emails/order-shipped"
import { orderTransferRequestEmail } from "../emails/order-transfer-request"
import { resetPasswordEmail } from "../emails/reset-password"
import { formatAddress, formatVariant } from "../emails/shared/format"
import { verifyEmail } from "../emails/verify-email"

const URL = "https://shop.example/tw/track?code=NL0001"

const order = {
  display_id: 1,
  metadata: { order_code: "NL0001" },
  currency_code: "twd",
  total: 1280,
  subtotal: 1280,
  shipping_total: 0,
  items: [
    {
      id: "item_1",
      product_title: "Knight LS TEE",
      variant_title: "Default variant",
      quantity: 1,
      unit_price: 1280,
      thumbnail: "https://media.example/tee.jpg",
    },
  ],
}

const paymentInfo = {
  method: "ATM",
  bank_code: "000",
  v_account: "1234567890",
  expire_date: "2027/01/01",
}

const orderEmails = {
  訂單確認: (trackOrderUrl?: string) =>
    orderPlacedEmail({ order, trackOrderUrl }),
  待付款: (trackOrderUrl?: string) =>
    awaitPaymentEmail({ order, paymentInfo, trackOrderUrl }),
  出貨通知: (trackOrderUrl?: string) =>
    orderShippedEmail({
      orderCode: "NL0001",
      items: order.items,
      trackOrderUrl,
    }),
}

/** 信裡每個連結的樣式和文字 */
const linksIn = (html: string) =>
  [...html.matchAll(/<a\s([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs, body]) => ({
    href: attrs.match(/href="([^"]*)"/)?.[1],
    style: attrs.match(/style="([^"]*)"/)?.[1],
    text: body.replace(/<!--[\s\S]*?-->|<[^>]+>/g, "").trim(),
  }))

describe("通知信的共用版面", () => {
  it.each(Object.entries(orderEmails))(
    "%s信有同一顆「查詢訂單狀態」按鈕，而且沒有別的連結",
    async (_name, email) => {
      const [reference] = linksIn(await render(orderEmails.訂單確認(URL)))
      const links = linksIn(await render(email(URL)))

      expect(links).toEqual([
        { href: URL, style: reference.style, text: "查詢訂單狀態" },
      ])
      expect(reference.style).toContain("background-color:#2c2c2c")
    }
  )

  it.each(Object.entries(orderEmails))(
    "%s信沒有查詢網址時不顯示按鈕（舊信補寄）",
    async (_name, email) => {
      expect(linksIn(await render(email()))).toEqual([])
    }
  )

  it("帳號相關的信用同一種按鈕", async () => {
    const [reference] = linksIn(await render(orderEmails.訂單確認(URL)))
    const links = await Promise.all(
      [
        verifyEmail({ verifyUrl: URL }),
        resetPasswordEmail({ resetUrl: URL }),
        adminResetPasswordEmail({ resetUrl: URL }),
        orderTransferRequestEmail({ orderCode: "NL0001", acceptUrl: URL }),
      ].map(async (email) => linksIn(await render(email)))
    )

    expect(links.map(([link]) => link.text)).toEqual([
      "驗證 Email",
      "重設密碼",
      "重設密碼",
      "確認移轉這筆訂單",
    ])
    links.forEach((found) => {
      expect(found).toHaveLength(1)
      expect(found[0]).toMatchObject({ href: URL, style: reference.style })
    })
  })

  it("中文標點後面沒有多出來的空格", async () => {
    const emails = [
      ...Object.values(orderEmails).map((email) => email(URL)),
      verifyEmail({ verifyUrl: URL }),
      resetPasswordEmail({ resetUrl: URL }),
      adminResetPasswordEmail({ resetUrl: URL }),
      orderTransferRequestEmail({ orderCode: "NL0001", acceptUrl: URL }),
    ]

    for (const email of emails) {
      const text = (await render(email)).replace(/<[^>]+>/g, "")
      expect(text).not.toMatch(/[，。！：][ \n]+[\u4e00-\u9fff]/)
    }
  })

  it("待付款信有繳費需要的資訊", async () => {
    const html = await render(orderEmails.待付款(URL))

    expect(html).toContain("以 ATM 轉帳完成付款")
    ;["000", "1234567890", "2027/01/01"].forEach((value) =>
      expect(html).toContain(value)
    )
  })
})

describe("formatAddress", () => {
  it("照台灣的寫法：郵遞區號、縣市、鄉鎮市區、路名", () => {
    expect(
      formatAddress({
        first_name: "王小明",
        last_name: "",
        postal_code: "100",
        province: "臺北市",
        city: "中正區",
        address_1: "範例路1號",
        address_2: "2樓",
        phone: "0900000000",
      })
    ).toBe("王小明 ・ 100 臺北市中正區範例路1號2樓 ・ 0900000000")
  })

  it("超商取貨沒有地址，只列收件人和電話", () => {
    expect(
      formatAddress({
        first_name: "王小明",
        address_1: "",
        phone: "0900000000",
      })
    ).toBe("王小明 ・ 0900000000")
  })

  it("沒有地址時回傳 null", () => {
    expect(formatAddress(null)).toBeNull()
  })
})

describe("formatVariant", () => {
  it.each([
    ["S / 黑", "S / 黑"],
    ["Default variant", null],
    [null, null],
  ])("%s → %s", (variant, expected) => {
    expect(formatVariant(variant)).toBe(expected)
  })
})
