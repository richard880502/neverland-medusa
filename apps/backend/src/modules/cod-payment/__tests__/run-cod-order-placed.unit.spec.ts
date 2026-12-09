/**
 * order.placed 的 COD 流程：建代收物流單、同步 ERP；非 COD 訂單兩件事都不碰
 * （預付訂單由 api/ecpay/callback/route.ts 處理，兩條路徑互斥）。
 */

const mockIsCod = jest.fn()
const mockContextRun = jest.fn()
const mockCreateRun = jest.fn()
const mockErpRun = jest.fn()

jest.mock("../lib/is-cod-order", () => ({
  isCodOrder: (...args: unknown[]) => mockIsCod(...args),
}))
jest.mock(
  "../../../workflows/ecpay-logistics/get-logistics-context-for-order",
  () => ({
    getEcpayLogisticsContextForOrderWorkflow: () => ({ run: mockContextRun }),
  })
)
jest.mock("../../../workflows/ecpay-logistics/create-logistics-order", () => ({
  createEcpayLogisticsOrderWorkflow: () => ({ run: mockCreateRun }),
}))
jest.mock("../../../workflows/neverland-erp-sync/sync-order-to-erp", () => ({
  syncOrderToErpWorkflow: () => ({ run: mockErpRun }),
}))

import { runCodOrderPlaced } from "../lib/run-cod-logistics"

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
const container = { resolve: jest.fn() } as never

const context = {
  alreadyCreatedId: null,
  storeSelection: {
    logistics_sub_type: "UNIMARTC2C",
    store_id: "131386",
    store_name: "測試店",
    address: "",
    telephone: "",
    out_side: "0",
    selected_at: "2026-12-09T00:00:00Z",
  },
  shippingSubType: "UNIMARTC2C",
  email: "a@b.com",
  total: 1280,
  shippingAddress: { firstName: "王小明", lastName: "", phone: "0912345678" },
}

beforeEach(() => {
  jest.clearAllMocks()
  mockContextRun.mockResolvedValue({ result: context })
  mockCreateRun.mockResolvedValue({ result: { allPayLogisticsId: "L1" } })
  mockErpRun.mockResolvedValue({ result: { status: "completed", order_id: "o1" } })
})

describe("runCodOrderPlaced", () => {
  it("does nothing for prepaid orders", async () => {
    mockIsCod.mockResolvedValue(false)
    await runCodOrderPlaced(container, "o1", logger)
    expect(mockContextRun).not.toHaveBeenCalled()
    expect(mockCreateRun).not.toHaveBeenCalled()
    expect(mockErpRun).not.toHaveBeenCalled()
  })

  it("creates a collection logistics order for the order total, then syncs ERP", async () => {
    mockIsCod.mockResolvedValue(true)
    await runCodOrderPlaced(container, "o1", logger)
    expect(mockCreateRun).toHaveBeenCalledWith({
      input: expect.objectContaining({
        orderId: "o1",
        isCollection: true,
        collectionAmount: 1280,
        goodsAmount: 1280,
        receiverName: "王小明",
      }),
    })
    expect(mockErpRun).toHaveBeenCalledWith({ input: { order_id: "o1" } })
  })

  it("still syncs ERP when the logistics order was already created", async () => {
    mockIsCod.mockResolvedValue(true)
    mockContextRun.mockResolvedValue({
      result: { ...context, alreadyCreatedId: "x" },
    })
    await runCodOrderPlaced(container, "o1", logger)
    expect(mockCreateRun).not.toHaveBeenCalled()
    expect(mockErpRun).toHaveBeenCalledTimes(1)
  })

  it("never throws when the ERP sync fails", async () => {
    mockIsCod.mockResolvedValue(true)
    mockErpRun.mockRejectedValue(new Error("down"))
    await expect(runCodOrderPlaced(container, "o1", logger)).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalled()
  })
})
