import type { MedusaContainer } from "@medusajs/framework/types"

import {
  ensureProductsInErp,
  fetchErpInventory,
  cancelOrderInErp,
  pingErp,
  resolveErpConfig,
  syncOrderToErp,
} from "../lib/erp-client"

const ORIGINAL_ENV = process.env

function mockFetchOnce(response: Partial<Response> & { json: () => Promise<unknown> }) {
  jest.spyOn(global, "fetch").mockResolvedValueOnce(response as Response)
}

/**
 * 模擬「container 解析不到 neverland_settings」的情境（例如單元測試環境
 * 本來就沒有真的 Medusa container）——`loadErpConfig` 對這種情況設計成
 * 靜默退回環境變數，不是拋例外，所以這個 fake container 剛好拿來驗證
 * 這條回退路徑，同時是大部分既有測試最單純的替身。
 */
const containerWithoutSettings = {
  resolve: () => {
    throw new Error("neverland_settings not registered in this test container")
  },
} as unknown as MedusaContainer

function containerWithStoredSettings(stored: Record<string, unknown>): MedusaContainer {
  return {
    resolve: () => ({
      getGroup: async () => stored,
    }),
  } as unknown as MedusaContainer
}

describe("resolveErpConfig（純函式，不用真的 container）", () => {
  it("後台設定優先於環境變數", () => {
    const config = resolveErpConfig(
      { api_base_url: "https://db.example.com", api_key: "db-key" },
      { ERP_API_BASE_URL: "https://env.example.com", ERP_API_KEY: "env-key" }
    )

    expect(config).toEqual({ baseUrl: "https://db.example.com", apiKey: "db-key" })
  })

  it("後台設定沒有值時退回環境變數", () => {
    const config = resolveErpConfig(
      {},
      { ERP_API_BASE_URL: "https://env.example.com", ERP_API_KEY: "env-key" }
    )

    expect(config).toEqual({ baseUrl: "https://env.example.com", apiKey: "env-key" })
  })

  it("網址結尾的斜線會被去掉", () => {
    const config = resolveErpConfig(
      { api_base_url: "https://db.example.com///", api_key: "db-key" },
      {}
    )

    expect(config?.baseUrl).toBe("https://db.example.com")
  })

  it("兩邊都沒有值回傳 null", () => {
    expect(resolveErpConfig({}, {})).toBeNull()
  })
})

describe("erp-client（透過 fake container 驗證退回環境變數的路徑）", () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    process.env = {
      ...ORIGINAL_ENV,
      ERP_API_BASE_URL: "http://localhost:59998",
      ERP_API_KEY: "test-key",
    }
  })

  afterAll(() => {
    process.env = ORIGINAL_ENV
  })

  describe("設定未生效", () => {
    it("缺少 ERP_API_BASE_URL 或 ERP_API_KEY 時直接回報失敗，不嘗試連線", async () => {
      delete process.env.ERP_API_BASE_URL
      const fetchSpy = jest.spyOn(global, "fetch")

      const result = await syncOrderToErp(containerWithoutSettings, {
        orderId: "order_1",
        items: [],
      })

      expect(result.ok).toBe(false)
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe("syncOrderToErp", () => {
    it("成功時回傳 movements", async () => {
      mockFetchOnce({
        ok: true,
        status: 201,
        json: async () => ({ movements: [{ id: "mov_1" }] }),
      })

      const result = await syncOrderToErp(containerWithoutSettings, {
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 2 }],
      })

      expect(result).toEqual({ ok: true, movements: [{ id: "mov_1" }] })
    })

    it("ERP 端回應是裸陣列時也能正確解析", async () => {
      mockFetchOnce({
        ok: true,
        status: 200,
        json: async () => [{ id: "mov_1" }],
      })

      const result = await syncOrderToErp(containerWithoutSettings, {
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 1 }],
      })

      expect(result).toEqual({ ok: true, movements: [{ id: "mov_1" }] })
    })

    it("4xx 業務錯誤（例如 SKU 找不到）回傳 ok:false 並帶上訊息", async () => {
      mockFetchOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: "SKU 找不到: SKU-1" }),
      })

      const result = await syncOrderToErp(containerWithoutSettings, {
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 1 }],
      })

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain("SKU 找不到")
      }
    })

    it("5xx 錯誤也回傳 ok:false，不 throw", async () => {
      mockFetchOnce({
        ok: false,
        status: 500,
        json: async () => ({}),
      })

      const result = await syncOrderToErp(containerWithoutSettings, {
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 1 }],
      })

      expect(result.ok).toBe(false)
    })

    it("網路層錯誤（例如逾時）回傳 ok:false，訊息包含底層錯誤原因", async () => {
      jest.spyOn(global, "fetch").mockRejectedValueOnce(new Error("fetch failed"))

      const result = await syncOrderToErp(containerWithoutSettings, {
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 1 }],
      })

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain("fetch failed")
      }
    })

    it("後台設定的網址/金鑰生效時，會用它們呼叫 ERP 而不是環境變數", async () => {
      const fetchSpy = jest
        .spyOn(global, "fetch")
        .mockResolvedValueOnce({
          ok: true,
          status: 201,
          json: async () => ({ movements: [] }),
        } as Response)

      await syncOrderToErp(
        containerWithStoredSettings({
          api_base_url: "https://db.example.com",
          api_key: "db-key",
        }),
        { orderId: "order_1", items: [{ sku: "SKU-1", quantity: 1 }] }
      )

      const [url, init] = fetchSpy.mock.calls[0]
      expect(String(url)).toContain("https://db.example.com")
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        "Bearer db-key"
      )
    })
  })

  describe("ensureProductsInErp", () => {
    it("成功時回傳 created／alreadyExisted", async () => {
      mockFetchOnce({
        ok: true,
        status: 200,
        json: async () => ({ created: ["SKU-1"], alreadyExisted: ["SKU-2"] }),
      })

      const result = await ensureProductsInErp(containerWithoutSettings, [
        { sku: "SKU-1", name: "商品 A" },
        { sku: "SKU-2", name: "商品 B" },
      ])

      expect(result).toEqual({
        ok: true,
        created: ["SKU-1"],
        alreadyExisted: ["SKU-2"],
      })
    })

    it("失敗時回傳 ok:false", async () => {
      mockFetchOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: "unauthorized" }),
      })

      const result = await ensureProductsInErp(containerWithoutSettings, [
        { sku: "SKU-1", name: "商品 A" },
      ])

      expect(result.ok).toBe(false)
    })
  })

  describe("inventory and cancellation", () => {
    it("fetches selected inventory SKUs", async () => {
      const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ items: [{ sku: "SKU A", warehouse: 2 }] }),
      } as Response)

      const result = await fetchErpInventory(containerWithoutSettings, ["SKU A"])

      expect(result).toEqual({ ok: true, items: [{ sku: "SKU A", warehouse: 2 }] })
      expect(String(fetchSpy.mock.calls[0][0])).toContain("skus=SKU%20A")
    })

    it("parses idempotent order cancellation", async () => {
      mockFetchOnce({
        ok: true,
        status: 200,
        json: async () => ({ status: "already_canceled", reversed: 0 }),
      })

      await expect(cancelOrderInErp(containerWithoutSettings, "order_1"))
        .resolves.toEqual({ ok: true, status: "already_canceled", reversed: 0 })
    })
  })

  describe("pingErp", () => {
    it("成功時回傳 ok:true", async () => {
      mockFetchOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })

      const result = await pingErp(containerWithoutSettings)

      expect(result).toEqual({ ok: true })
    })

    it("認證失敗時回傳 ok:false 並帶上原因", async () => {
      mockFetchOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: "請重新登入" }),
      })

      const result = await pingErp(containerWithoutSettings)

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain("請重新登入")
      }
    })
  })
})
