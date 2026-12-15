import type { MedusaContainer } from "@medusajs/framework/types"
import { createProductCategoriesWorkflow } from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  PROVIDERS,
  completeCart,
  createAdmin,
  createCart,
  httpSuite,
  registerCustomer,
  seedStore,
  selectPayment,
  waitFor,
  type StoreFixture,
} from "../helpers/store"

const ORDER_DETAIL_FIELDS =
  "*payment_collections.payments,*items,*items.metadata,*items.variant,*items.product,+metadata"
const ORDER_LIST_FIELDS =
  "*items,+items.metadata,*items.variant,*items.product,+metadata"
const ORDER_CODE = /^NL\d{8}-/

type AuthHeaders = Record<string, string>

async function readOrder(
  container: MedusaContainer,
  id: string,
  fields: string
): Promise<any> {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "order", fields, filters: { id } })

  return data[0]
}

async function waitForOrderCode(
  container: MedusaContainer,
  id: string
): Promise<any> {
  return waitFor(
    () => readOrder(container, id, ORDER_DETAIL_FIELDS),
    (order) =>
      typeof order?.metadata?.order_code === "string" &&
      ORDER_CODE.test(order.metadata.order_code)
  )
}

async function placeBankTransferOrder(
  api: any,
  fixture: StoreFixture,
  headers?: AuthHeaders
): Promise<string> {
  const cart = await createCart(api, fixture, {
    headers,
    shippingOptionId: fixture.shippingOptionIds.mainland,
  })

  await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer, { headers })
  await completeCart(api, fixture, cart.id, headers)

  return cart.id
}

function expectOrderContract(order: any, fixture: StoreFixture): void {
  expect(order).toBeDefined()
  expect(order.metadata.order_code).toMatch(ORDER_CODE)
  expect(order.total).toBe(600)
  expect(order.items[0].product_title).toBeTruthy()
  expect(order.items[0].variant.id).toBe(fixture.variantId)
  expect(order.items[0].product.id).toBe(fixture.productId)
  expect(order.payment_collections[0].payments[0].provider_id).toBe(
    PROVIDERS.bankTransfer
  )
}

describe("Store API 欄位契約", () => {
  let fixture: StoreFixture
  let member: { customerId: string; headers: AuthHeaders }

  httpSuite(({ api, getContainer }) => {
    beforeAll(async () => {
      fixture = await seedStore(getContainer())
      await createAdmin(api, getContainer())
      member = await registerCustomer(api, fixture, "member@example.com")
    })

    it("會員訂單明細保留 order_code 與商品欄位", async () => {
      const orderId = await placeBankTransferOrder(api, fixture, member.headers)
      const order = await waitForOrderCode(getContainer(), orderId)

      expectOrderContract(order, fixture)
    })

    it("訪客訂單明細保留 order_code 與商品欄位", async () => {
      const orderId = await placeBankTransferOrder(api, fixture)
      const order = await waitForOrderCode(getContainer(), orderId)

      expectOrderContract(order, fixture)
    })

    it("訂單列表保留 order_code 與商品欄位", async () => {
      await placeBankTransferOrder(api, fixture, member.headers)

      const orders = await waitFor(
        async () => {
          const { data } = await api.get("/store/orders", {
            headers: member.headers,
            params: { fields: ORDER_LIST_FIELDS },
          })

          return data.orders ?? []
        },
        (list) =>
          list.length > 0 &&
          typeof list[0].metadata?.order_code === "string" &&
          ORDER_CODE.test(list[0].metadata.order_code)
      )

      expect(orders[0].metadata.order_code).toMatch(ORDER_CODE)
      expect(orders[0].items[0].variant.id).toBe(fixture.variantId)
      expect(orders[0].items[0].product.id).toBe(fixture.productId)
    })

    it("未登入讀不到訂單列表", async () => {
      const response = await api.get("/store/orders", {
        headers: fixture.storeHeaders,
        params: { fields: ORDER_LIST_FIELDS },
        validateStatus: () => true,
      })

      expect(response.status).toBe(401)
      // 401 之外也要證明沒有外洩任何訂單資料
      expect(response.data?.orders ?? []).toHaveLength(0)
    })

    it("商品列表保留計算價、庫存量與 metadata", async () => {
      const productService = getContainer().resolve(Modules.PRODUCT)

      await productService.updateProducts(fixture.productId, {
        metadata: { legacy_slug: "old-shirt" },
      })

      const { data } = await api.get("/store/products", {
        headers: fixture.storeHeaders,
        params: {
          region_id: fixture.regionId,
          fields:
            "*variants.calculated_price,+variants.inventory_quantity,*variants.images,*variants.options,+metadata,+tags,*categories",
        },
      })

      const product = data.products.find(
        (item: any) => item.id === fixture.productId
      )

      expect(product).toBeDefined()
      expect(product.variants[0].calculated_price.calculated_amount).toBe(500)
      expect(product.variants[0].inventory_quantity).toBe(100)
      expect(product.variants[0].metadata.test_key).toBe("variant-metadata")
      expect(product.metadata.legacy_slug).toBe("old-shirt")
    })

    it("購物車保留 metadata 與商品欄位", async () => {
      const cart = await createCart(api, fixture, {
        metadata: { ecpay_cvs: { store_id: "131386" } },
        shippingOptionId: fixture.shippingOptionIds.mainland,
      })

      const detail = (
        await api.get(`/store/carts/${cart.id}`, {
          headers: fixture.storeHeaders,
          params: {
            fields:
              "*items, *region, *items.product, *items.variant, *items.thumbnail, *items.metadata, +items.total, *promotions, +shipping_methods.name, +metadata",
          },
        })
      ).data.cart

      expect(detail.metadata.ecpay_cvs.store_id).toBe("131386")
      expect(detail.items[0].total).toBe(500)
      expect(detail.items[0].product.id).toBe(fixture.productId)
      expect(detail.items[0].variant.id).toBe(fixture.variantId)
      expect(detail.region).toBeTruthy()

      const minimal = (
        await api.get(`/store/carts/${cart.id}`, {
          headers: fixture.storeHeaders,
          params: {
            fields:
              "id,total,metadata,shipping_address.address_1,shipping_methods.shipping_option_id",
          },
        })
      ).data.cart

      expect(minimal.id).toBe(cart.id)
      expect(minimal.total).toBe(500)
      expect(minimal.metadata.ecpay_cvs.store_id).toBe("131386")
      expect(minimal.shipping_address.address_1).toBe("測試路 1 號")
      expect(minimal.shipping_methods[0].shipping_option_id).toBe(
        fixture.shippingOptionIds.mainland
      )
    })

    it("購物車保留付款憑證資料", async () => {
      const cart = await createCart(api, fixture)
      await selectPayment(api, fixture, cart.id, PROVIDERS.bankTransfer)

      const { data } = await api.get(`/store/carts/${cart.id}`, {
        headers: fixture.storeHeaders,
        params: {
          fields: "id,payment_collection.id,payment_collection.payment_sessions.*",
        },
      })

      const session = data.cart.payment_collection.payment_sessions.find(
        (item: any) => item.provider_id === PROVIDERS.bankTransfer
      )

      expect(session).toBeDefined()
      expect(typeof session.data).toBe("object")
    })

    it("運型選項保留 ECPay 物流子類型", async () => {
      const cart = await createCart(api, fixture)

      const { data } = await api.get("/store/shipping-options", {
        headers: fixture.storeHeaders,
        params: { cart_id: cart.id, fields: "+metadata" },
      })

      const unimart = data.shipping_options.find(
        (option: any) => option.id === fixture.shippingOptionIds.cvsUnimart
      )

      expect(unimart).toBeDefined()
      expect(unimart.metadata.ecpay_logistics_sub_type).toBe("UNIMARTC2C")
    })

    it("商品分類保留 metadata", async () => {
      const { result: [category] } =
        await createProductCategoriesWorkflow(getContainer()).run({
          input: {
            product_categories: [
              {
                name: "測試分類",
                description: "整合測試用",
                is_active: true,
                metadata: { legacy_id: "cat-1" },
              },
            ],
          },
        })

      const { data } = await api.get("/store/product-categories", {
        headers: fixture.storeHeaders,
        params: { fields: "id,name,description,+metadata" },
      })

      const found = data.product_categories.find(
        (item: any) => item.id === category.id
      )

      expect(found).toBeDefined()
      expect(found.name).toBe("測試分類")
      expect(found.metadata.legacy_id).toBe("cat-1")
    })
  })
})
