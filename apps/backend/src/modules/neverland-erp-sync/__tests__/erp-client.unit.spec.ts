import { ensureProductsInErp, syncOrderToErp } from "../lib/erp-client"

const ORIGINAL_ENV = process.env

function mockFetchOnce(response: Partial<Response> & { json: () => Promise<unknown> }) {
  jest.spyOn(global, "fetch").mockResolvedValueOnce(response as Response)
}

describe("erp-client", () => {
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

  describe("環境變數未設定", () => {
    it("缺少 ERP_API_BASE_URL 或 ERP_API_KEY 時直接回報失敗，不嘗試連線", async () => {
      delete process.env.ERP_API_BASE_URL
      const fetchSpy = jest.spyOn(global, "fetch")

      const result = await syncOrderToErp({ orderId: "order_1", items: [] })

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

      const result = await syncOrderToErp({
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

      const result = await syncOrderToErp({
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

      const result = await syncOrderToErp({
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

      const result = await syncOrderToErp({
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 1 }],
      })

      expect(result.ok).toBe(false)
    })

    it("網路層錯誤（例如逾時）回傳 ok:false，訊息包含底層錯誤原因", async () => {
      jest.spyOn(global, "fetch").mockRejectedValueOnce(new Error("fetch failed"))

      const result = await syncOrderToErp({
        orderId: "order_1",
        items: [{ sku: "SKU-1", quantity: 1 }],
      })

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain("fetch failed")
      }
    })
  })

  describe("ensureProductsInErp", () => {
    it("成功時回傳 created／alreadyExisted", async () => {
      mockFetchOnce({
        ok: true,
        status: 200,
        json: async () => ({ created: ["SKU-1"], alreadyExisted: ["SKU-2"] }),
      })

      const result = await ensureProductsInErp([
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

      const result = await ensureProductsInErp([{ sku: "SKU-1", name: "商品 A" }])

      expect(result.ok).toBe(false)
    })
  })
})
