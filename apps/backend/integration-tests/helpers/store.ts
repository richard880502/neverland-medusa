import "./env"

import Redis from "ioredis"
import type {
  MedusaContainer,
  UpdateShippingOptionDTO,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createInventoryLevelsWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  createUserAccountWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { TEST_ENV, outgoingRequests, stubOutgoing } from "./env"

export const PROVIDERS = {
  test: "pp_system_default",
  cod: "pp_cod_cod",
  bankTransfer: "pp_bank-transfer_bank-transfer",
  ecpay: "pp_ecpay_ecpay",
} as const

export type Headers = Record<string, string>

export type StoreFixture = {
  storeHeaders: Headers
  regionId: string
  salesChannelId: string
  productId: string
  variantId: string
  inventoryItemId: string
  stockLocationId: string
  shippingOptionIds: {
    mainland: string
    island: string
    cvsUnimart: string
    cvsFami: string
  }
}

const ADMIN_EMAIL = "admin@example.com"
const ADMIN_PASSWORD = "test-password-1"

/** Wrapper around medusaIntegrationTestRunner. Every spec uses this and nothing else. */
export function httpSuite(
  suite: (options: { api: any; getContainer: () => MedusaContainer }) => void
): void {
  jest.setTimeout(180000)

  let redis: Redis | null = null

  const getRedis = (): Redis => {
    if (!redis) {
      redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379/9", {
        maxRetriesPerRequest: null,
      })
    }
    return redis
  }

  medusaIntegrationTestRunner({
    cwd: process.cwd(),
    inApp: true,
    env: TEST_ENV,
    hooks: {
      // 清掉上一個 spec 檔留下的事件，避免外洩到這個檔
      beforeServerStart: async () => {
        const client = new Redis(
          process.env.REDIS_URL ?? "redis://localhost:6379/9",
          { maxRetriesPerRequest: null }
        )
        await client.flushdb()
        await client.quit()
      },
    },
    testSuite: ({ api, getContainer }) => {
      beforeEach(async () => {
        const keys = await getRedis().keys("*ratelimit*")
        if (keys.length > 0) {
          await getRedis().del(...keys)
        }
        outgoingRequests.length = 0
        stubOutgoing(null)
      })

      afterAll(async () => {
        if (redis) {
          await redis.quit()
          redis = null
        }
      })

      suite({ api, getContainer })
    },
  })
}

export async function seedStore(
  container: MedusaContainer
): Promise<StoreFixture> {
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT
  )

  const {
    result: [salesChannel],
  } = await createSalesChannelsWorkflow(container).run({
    input: {
      salesChannelsData: [
        { name: "測試商店", description: "Integration test" },
      ],
    },
  })

  const {
    result: [apiKey],
  } = await createApiKeysWorkflow(container).run({
    input: {
      api_keys: [
        {
          title: "測試 Publishable API Key",
          type: "publishable",
          created_by: "",
        },
      ],
    },
  })

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: { id: apiKey.id, add: [salesChannel.id] },
  })

  // 既有 store 就沿用，避免重複建立
  const { data: stores } = await query.graph({
    entity: "store",
    fields: ["id"],
  })

  if (stores.length === 0) {
    await createStoresWorkflow(container).run({
      input: {
        stores: [
          {
            name: "測試商店",
            supported_currencies: [{ currency_code: "twd", is_default: true }],
            default_sales_channel_id: salesChannel.id,
          },
        ],
      },
    })
  } else {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: stores[0].id },
        update: {
          supported_currencies: [{ currency_code: "twd", is_default: true }],
          default_sales_channel_id: salesChannel.id,
        },
      },
    })
  }

  const { result: regionResult } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "台灣",
          currency_code: "twd",
          countries: ["tw"],
          payment_providers: [
            PROVIDERS.test,
            PROVIDERS.cod,
            PROVIDERS.bankTransfer,
            PROVIDERS.ecpay,
          ],
        },
      ],
    },
  })
  const region = regionResult[0]

  await createTaxRegionsWorkflow(container).run({
    input: [{ country_code: "tw", provider_id: "tp_system" }],
  })

  const {
    result: [stockLocation],
  } = await createStockLocationsWorkflow(container).run({
    input: {
      locations: [
        {
          name: "測試倉庫",
          address: {
            address_1: "測試路 1 號",
            city: "台北市",
            country_code: "TW",
          },
        },
      ],
    },
  })

  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
    [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
  })

  const { data: shippingProfiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id", "name"],
  })

  let shippingProfile = shippingProfiles.find(
    (profile) => profile.name === "default"
  )

  if (!shippingProfile) {
    const {
      result: [createdProfile],
    } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "default", type: "default" }] },
    })
    shippingProfile = createdProfile
  }

  const fulfillmentSet = await fulfillmentModuleService.createFulfillmentSets({
    name: "測試履約",
    type: "shipping",
    service_zones: [
      {
        name: "台灣",
        geo_zones: [{ country_code: "tw", type: "country" }],
      },
    ],
  })

  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
    [Modules.FULFILLMENT]: { fulfillment_set_id: fulfillmentSet.id },
  })

  const serviceZoneId = fulfillmentSet.service_zones[0].id

  const buildOption = (
    name: string,
    code: string,
    amount: number,
    outlyingIsland?: "false" | "true"
  ) => ({
    name,
    price_type: "flat" as const,
    provider_id: "manual_manual",
    service_zone_id: serviceZoneId,
    shipping_profile_id: shippingProfile.id,
    type: { label: name, description: name, code },
    prices: [{ currency_code: "twd", amount }],
    rules: [
      { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
      { attribute: "is_return", value: "false", operator: "eq" as const },
      ...(outlyingIsland
        ? [
            {
              attribute: "is_outlying_island",
              value: outlyingIsland,
              operator: "eq" as const,
            },
          ]
        : []),
    ],
  })

  const { result: shippingOptions } = await createShippingOptionsWorkflow(
    container
  ).run({
    input: [
      buildOption("宅配（本島）", "test-mainland", 100, "false"),
      buildOption("宅配（外島）", "test-island", 220, "true"),
      buildOption("7-11 取貨", "test-cvs-unimart", 60),
      buildOption("全家取貨", "test-cvs-fami", 60),
    ],
  })

  // workflow 的型別沒有 metadata，改用 module service 補上
  const unimart = shippingOptions.find(
    (option) => option.name === "7-11 取貨"
  )!
  const fami = shippingOptions.find((option) => option.name === "全家取貨")!

  await fulfillmentModuleService.updateShippingOptions(unimart.id, {
    metadata: { ecpay_logistics_sub_type: "UNIMARTC2C" },
  } as UpdateShippingOptionDTO)
  await fulfillmentModuleService.updateShippingOptions(fami.id, {
    metadata: { ecpay_logistics_sub_type: "FAMIC2C" },
  } as UpdateShippingOptionDTO)

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: stockLocation.id, add: [salesChannel.id] },
  })

  const {
    result: [product],
  } = await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "測試上衣",
          handle: "test-shirt",
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: shippingProfile.id,
          options: [{ title: "尺寸", values: ["M"] }],
          variants: [
            {
              title: "M",
              sku: "TEST-M",
              manage_inventory: true,
              options: { 尺寸: "M" },
              metadata: { test_key: "variant-metadata" },
              prices: [{ currency_code: "twd", amount: 500 }],
            },
          ],
          sales_channels: [{ id: salesChannel.id }],
        },
      ],
    },
  })

  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "inventory_items.inventory_item_id"],
    filters: { id: product.variants[0].id },
  })

  const inventoryItem = variants[0].inventory_items[0]

  await createInventoryLevelsWorkflow(container).run({
    input: {
      inventory_levels: [
        {
          location_id: stockLocation.id,
          inventory_item_id: inventoryItem.inventory_item_id,
          stocked_quantity: 100,
        },
      ],
    },
  })

  const publishableToken: string = apiKey.token

  return {
    storeHeaders: { "x-publishable-api-key": publishableToken },
    regionId: region.id,
    salesChannelId: salesChannel.id,
    productId: product.id,
    variantId: product.variants[0].id,
    inventoryItemId: inventoryItem.inventory_item_id,
    stockLocationId: stockLocation.id,
    shippingOptionIds: {
      mainland: shippingOptions.find((option) => option.name === "宅配（本島）")!
        .id,
      island: shippingOptions.find((option) => option.name === "宅配（外島）")!
        .id,
      cvsUnimart: unimart.id,
      cvsFami: fami.id,
    },
  }
}

function decodeAuthIdentityId(token: string): string {
  const payload = token.split(".")[1]
  const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
  return decoded.auth_identity_id
}

export async function createAdmin(
  api: any,
  container: MedusaContainer
): Promise<{ userId: string; headers: Headers }> {
  const registered = (
    await api.post("/auth/user/emailpass/register", {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    })
  ).data

  const authIdentityId = decodeAuthIdentityId(registered.token)

  const { result: user } = await createUserAccountWorkflow(container).run({
    input: {
      authIdentityId,
      userData: { email: ADMIN_EMAIL, first_name: "測試" },
    },
  })

  const auth = (
    await api.post("/auth/user/emailpass", {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    })
  ).data

  return {
    userId: user.id,
    headers: { authorization: `Bearer ${auth.token}` },
  }
}

export async function registerCustomer(
  api: any,
  fixture: StoreFixture,
  email: string,
  password: string = "test-password-1"
): Promise<{ customerId: string; headers: Headers }> {
  const registered = (
    await api.post("/auth/customer/emailpass/register", {
      email,
      password,
    })
  ).data

  const created = (
    await api.post(
      "/store/customers",
      { email, first_name: "測試" },
      {
        headers: {
          ...fixture.storeHeaders,
          authorization: `Bearer ${registered.token}`,
        },
      }
    )
  ).data

  const auth = (
    await api.post("/auth/customer/emailpass", { email, password })
  ).data

  return {
    customerId: created.customer.id,
    headers: {
      "x-publishable-api-key": fixture.storeHeaders["x-publishable-api-key"],
      authorization: `Bearer ${auth.token}`,
    },
  }
}

export async function createCart(
  api: any,
  fixture: StoreFixture,
  options: {
    headers?: Headers
    email?: string
    postalCode?: string
    city?: string
    quantity?: number
    shippingOptionId?: string
    metadata?: Record<string, unknown>
  } = {}
): Promise<any> {
  const headers = options.headers ?? fixture.storeHeaders

  const address = {
    first_name: "小明",
    last_name: "王",
    address_1: "測試路 1 號",
    city: options.city ?? "台北市",
    country_code: "tw",
    postal_code: options.postalCode ?? "100",
    phone: "0912345678",
  }

  const { data } = await api.post(
    "/store/carts",
    {
      region_id: fixture.regionId,
      sales_channel_id: fixture.salesChannelId,
      email: options.email ?? "guest@example.com",
      items: [{ variant_id: fixture.variantId, quantity: options.quantity ?? 1 }],
      shipping_address: address,
      billing_address: address,
      ...(options.metadata ? { metadata: options.metadata } : {}),
    },
    { headers }
  )

  let cart = data.cart

  if (options.shippingOptionId) {
    const shipping = await api.post(
      `/store/carts/${cart.id}/shipping-methods`,
      { option_id: options.shippingOptionId },
      { headers }
    )
    cart = shipping.data.cart
  }

  return cart
}

export async function selectPayment(
  api: any,
  fixture: StoreFixture,
  cartId: string,
  providerId: string,
  options: { headers?: Headers; data?: Record<string, unknown> } = {}
): Promise<any> {
  const headers = options.headers ?? fixture.storeHeaders

  const collection = (
    await api.post(
      "/store/payment-collections",
      { cart_id: cartId },
      { headers }
    )
  ).data

  const session = (
    await api.post(
      `/store/payment-collections/${collection.payment_collection.id}/payment-sessions`,
      options.data
        ? { provider_id: providerId, data: options.data }
        : { provider_id: providerId },
      { headers }
    )
  ).data

  const sessions = session.payment_collection.payment_sessions ?? []
  const matched = sessions.find((item) => item.provider_id === providerId)

  if (!matched) {
    throw new Error(`No payment session found for provider ${providerId}`)
  }

  return matched
}

export async function completeCart(
  api: any,
  fixture: StoreFixture,
  cartId: string,
  headers?: Headers
): Promise<{ status: number; data: any }> {
  const response = await api.post(`/store/carts/${cartId}/complete`, {}, {
    headers: headers ?? fixture.storeHeaders,
    validateStatus: () => true,
  })

  return { status: response.status, data: response.data }
}

export async function waitFor<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs: number = 10000
): Promise<T> {
  const startedAt = Date.now()
  let value = await read()

  while (!done(value)) {
    if (Date.now() - startedAt >= timeoutMs) {
      return value
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
    value = await read()
  }

  return value
}
