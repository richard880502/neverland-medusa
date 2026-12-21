import { render } from "@react-email/components"

import { orderPlacedEmail } from "../emails/order-placed"

const order = {
  id: "order_1",
  display_id: 1,
  email: "buyer@example.com",
  currency_code: "twd",
  total: 2680,
  subtotal: 2620,
  shipping_total: 60,
  metadata: { order_code: "NL0001" },
  items: [
    {
      id: "item_shao",
      product_title: "《Shao》潑墨刷黃彎刀牛仔褲",
      variant_title: "M",
      quantity: 1,
      unit_price: 1880,
    },
    {
      id: "item_tee",
      product_title: "《NEVERLAND 》Twig Tee",
      variant_title: "L",
      quantity: 1,
      unit_price: 740,
    },
  ],
} as never

const countOf = (html: string, text: string) => html.split(text).length - 1

describe("order-placed email", () => {
  it("marks pre-order items and says when the order ships", async () => {
    const html = await render(orderPlacedEmail({ order, preorderItemIds: ["item_shao"] }))

    expect(html).toContain("訂單含預購商品")
    // 只有預購的那一件標示，一般商品不標
    expect(countOf(html, "預購・")).toBe(1)
    expect(html).toContain("下單後約 2–3 週出貨")
  })

  it("says nothing about pre-orders when there are none", async () => {
    const html = await render(orderPlacedEmail({ order }))

    expect(html).not.toContain("預購")
  })
})
