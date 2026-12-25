import {
  ABANDONED_CART_DEFAULT_PERIOD,
  ABANDONED_CART_IDLE_MINUTES,
  ABANDONED_CART_LIST_LIMIT,
  CART_COOKIE_DAYS,
  buildAbandonedCartsReport,
  resolvePeriodDays,
  scanSince,
  type CartInput,
} from "../abandoned-carts"

const NOW = new Date("2026-12-25T12:00:00Z")
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()

const line = (overrides: Record<string, unknown> = {}) => ({
  id: "item_1",
  title: "M",
  product_id: "prod_tee",
  product_title: "測試上衣",
  variant_id: "variant_m",
  variant_title: "M",
  thumbnail: null,
  quantity: 1,
  unit_price: 1000,
  created_at: ago(3 * DAY),
  updated_at: ago(3 * DAY),
  ...overrides,
})

const cart = (overrides: Partial<CartInput> = {}): CartInput => ({
  id: "cart_1",
  email: null,
  customer_id: null,
  customer: null,
  currency_code: "twd",
  created_at: ago(3 * DAY),
  updated_at: ago(3 * DAY),
  completed_at: null,
  shipping_address: null,
  shipping_methods: [],
  payment_collection: null,
  items: [line()],
  ...overrides,
})

const report = (carts: CartInput[], periodDays = 30) =>
  buildAbandonedCartsReport(carts, { now: NOW, periodDays })

describe("未結帳購物車：哪些購物車算數", () => {
  it("放了商品、超過一小時沒動、還沒結帳的才算", () => {
    const result = report([cart()])

    expect(result.summary.carts).toBe(1)
    expect(result.summary.quantity).toBe(1)
    expect(result.summary.amount).toBe(1000)
    expect(result.currency_code).toBe("twd")
    expect(result.idle_minutes).toBe(ABANDONED_CART_IDLE_MINUTES)
  })

  it("已經結帳（變成訂單）的不算", () => {
    expect(report([cart({ completed_at: ago(2 * DAY) })]).summary.carts).toBe(0)
  })

  it("沒有商品、或數量是 0 的不算", () => {
    expect(report([cart({ items: [] })]).summary.carts).toBe(0)
    expect(report([cart({ items: null })]).summary.carts).toBe(0)
    expect(
      report([cart({ items: [line({ quantity: 0 })] })]).summary.carts
    ).toBe(0)
  })

  it("一小時內還有動作的不算（客人可能還在逛）", () => {
    const active = cart({
      created_at: ago(10 * MINUTE),
      updated_at: ago(10 * MINUTE),
      items: [
        line({ created_at: ago(10 * MINUTE), updated_at: ago(10 * MINUTE) }),
      ],
    })

    expect(report([active]).summary.carts).toBe(0)
  })

  it("購物車本身很久沒更新，但剛加了商品，也算還在逛", () => {
    const stillShopping = cart({
      items: [line({ updated_at: ago(5 * MINUTE) })],
    })

    expect(report([stillShopping]).summary.carts).toBe(0)
  })

  it("最後動作早於統計期間的不算", () => {
    const old = cart({
      created_at: ago(10 * DAY),
      updated_at: ago(10 * DAY),
      items: [line({ created_at: ago(10 * DAY), updated_at: ago(10 * DAY) })],
    })

    expect(report([old], 7).summary.carts).toBe(0)
    expect(report([old], 30).summary.carts).toBe(1)
  })

  it("最後動作時間取購物車和品項裡最晚的那個", () => {
    const result = report([
      cart({
        updated_at: ago(5 * DAY),
        items: [line({ updated_at: ago(2 * DAY) })],
      }),
    ])

    expect(result.carts[0].last_activity_at).toBe(ago(2 * DAY))
  })
})

describe("未結帳購物車：停在哪一步", () => {
  const stageOf = (overrides: Partial<CartInput>) =>
    report([cart(overrides)]).carts[0].stage

  it("只放進購物車", () => {
    expect(stageOf({})).toBe("cart")
  })

  it("會員一開始就有的空地址（只有國家）不算填過收件資料", () => {
    expect(
      stageOf({ shipping_address: { first_name: null, phone: null } })
    ).toBe("cart")
  })

  it("有姓名和電話才算填了收件資料", () => {
    expect(
      stageOf({
        shipping_address: { first_name: "小明", phone: "0912345678" },
      })
    ).toBe("address")
  })

  it("選了運送方式", () => {
    expect(stageOf({ shipping_methods: [{ id: "sm_1" }] })).toBe("shipping")
  })

  it("到了付款這一步", () => {
    expect(
      stageOf({
        shipping_methods: [{ id: "sm_1" }],
        payment_collection: { payment_sessions: [{ id: "payses_1" }] },
      })
    ).toBe("payment")
  })

  it("每一步各有幾台", () => {
    const result = report([
      cart({ id: "a" }),
      cart({ id: "b" }),
      cart({ id: "c", shipping_methods: [{ id: "sm_1" }] }),
    ])

    expect(result.summary.by_stage).toEqual({
      cart: 2,
      address: 0,
      shipping: 1,
      payment: 0,
    })
  })
})

describe("未結帳購物車：商品統計", () => {
  it("同一件商品跨購物車、跨規格加總，件數多的排前面", () => {
    const result = report([
      cart({
        id: "a",
        items: [
          line({ id: "i1", quantity: 2 }),
          line({
            id: "i2",
            product_id: "prod_cap",
            product_title: "測試帽子",
            variant_id: "variant_cap",
            variant_title: "F",
            unit_price: 500,
          }),
        ],
      }),
      cart({
        id: "b",
        items: [
          line({
            id: "i3",
            variant_id: "variant_l",
            variant_title: "L",
            quantity: 3,
          }),
        ],
      }),
    ])

    expect(result.products.map((p) => p.product_id)).toEqual([
      "prod_tee",
      "prod_cap",
    ])
    expect(result.products[0]).toMatchObject({
      title: "測試上衣",
      carts: 2,
      quantity: 5,
      amount: 5000,
      variants: [
        { variant_id: "variant_l", title: "L", quantity: 3 },
        { variant_id: "variant_m", title: "M", quantity: 2 },
      ],
    })
    expect(result.summary).toMatchObject({
      carts: 2,
      quantity: 6,
      amount: 5500,
    })
  })

  it("同一台購物車裡同商品放兩個規格，只算一台", () => {
    const result = report([
      cart({
        items: [
          line({ id: "i1" }),
          line({ id: "i2", variant_id: "variant_l", variant_title: "L" }),
        ],
      }),
    ])

    expect(result.products[0].carts).toBe(1)
    expect(result.products[0].quantity).toBe(2)
  })

  it("金額讀得懂數字、字串和 BigNumber 物件", () => {
    const result = report([
      cart({
        items: [
          line({ id: "i1", unit_price: "1200" }),
          line({ id: "i2", unit_price: { numeric: 800 }, quantity: "2" }),
        ],
      }),
    ])

    expect(result.summary.amount).toBe(2800)
    expect(result.summary.quantity).toBe(3)
  })

  it("商品已刪除的品項用名稱歸在一起", () => {
    const result = report([
      cart({ items: [line({ product_id: null, product_title: "舊商品" })] }),
    ])

    expect(result.products[0].product_id).toBe("deleted:舊商品")
    expect(result.products[0].title).toBe("舊商品")
  })
})

describe("未結帳購物車：明細", () => {
  it("有註冊帳號才算會員（訪客結帳也有 customer_id）", () => {
    const result = report([
      cart({ id: "a", customer_id: "cus_1", customer: { has_account: true } }),
      cart({ id: "b", customer_id: "cus_2", customer: { has_account: false } }),
      cart({ id: "c" }),
    ])

    expect(result.summary.member_carts).toBe(1)
    expect(result.summary.guest_carts).toBe(2)
  })

  it("最近有動作的排前面，最多列出上限的台數，總覽仍算全部", () => {
    const many = Array.from({ length: ABANDONED_CART_LIST_LIMIT + 5 }, (_, i) =>
      cart({
        id: `cart_${i}`,
        updated_at: ago(2 * DAY + i * MINUTE),
        items: [line({ updated_at: ago(2 * DAY + i * MINUTE) })],
      })
    )

    const result = report(many)

    expect(result.summary.carts).toBe(ABANDONED_CART_LIST_LIMIT + 5)
    expect(result.carts).toHaveLength(ABANDONED_CART_LIST_LIMIT)
    expect(result.carts[0].id).toBe("cart_0")
  })

  it("明細列出每個品項的名稱、規格和數量", () => {
    expect(report([cart()]).carts[0].lines).toEqual([
      { title: "測試上衣", variant_title: "M", quantity: 1 },
    ])
  })
})

describe("未結帳購物車：期間", () => {
  it("只接受可選的期間，其他一律用預設", () => {
    expect(resolvePeriodDays("7")).toBe(7)
    expect(resolvePeriodDays(90)).toBe(90)
    expect(resolvePeriodDays(["30"])).toBe(30)
    expect(resolvePeriodDays("365")).toBe(ABANDONED_CART_DEFAULT_PERIOD)
    expect(resolvePeriodDays(undefined)).toBe(ABANDONED_CART_DEFAULT_PERIOD)
    expect(resolvePeriodDays("abc")).toBe(ABANDONED_CART_DEFAULT_PERIOD)
  })

  it("讀資料時往前多抓購物車 cookie 的有效天數", () => {
    expect(scanSince(NOW, 30).toISOString()).toBe(
      ago((30 + CART_COOKIE_DAYS) * DAY)
    )
  })
})
