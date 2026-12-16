/**
 * order.placed 的 COD 流程：建代收物流單、同步 ERP；非 COD 訂單兩件事都不碰
 * （預付訂單由 api/ecpay/callback/route.ts 處理，兩條路徑互斥）。
 * 物流單本身的規則在 integration-tests/http/logistics-orders.spec.ts。
 */

const mockIsCod = jest.fn()
const mockLogisticsRun = jest.fn()
const mockErpRun = jest.fn()

jest.mock("../lib/is-cod-order", () => ({
  isCodOrder: (...args: unknown[]) => mockIsCod(...args),
}))
jest.mock(
  "../../../workflows/ecpay-logistics/create-logistics-for-order",
  () => ({
    createLogisticsForOrderWorkflow: () => ({ run: mockLogisticsRun }),
  })
)
jest.mock("../../../workflows/neverland-erp-sync/sync-order-to-erp", () => ({
  syncOrderToErpWorkflow: () => ({ run: mockErpRun }),
}))

import { runCodOrderPlaced } from "../lib/run-cod-logistics"

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
const container = { resolve: jest.fn() } as never

beforeEach(() => {
  jest.clearAllMocks()
  mockLogisticsRun.mockResolvedValue({ result: { status: "created" } })
  mockErpRun.mockResolvedValue({ result: { status: "completed", order_id: "o1" } })
})

describe("runCodOrderPlaced", () => {
  it("does nothing for prepaid orders", async () => {
    mockIsCod.mockResolvedValue(false)
    await runCodOrderPlaced(container, "o1", logger)
    expect(mockLogisticsRun).not.toHaveBeenCalled()
    expect(mockErpRun).not.toHaveBeenCalled()
  })

  it("creates the logistics order, then syncs ERP", async () => {
    mockIsCod.mockResolvedValue(true)
    await runCodOrderPlaced(container, "o1", logger)
    expect(mockLogisticsRun).toHaveBeenCalledWith({
      input: { orderId: "o1", trigger: "auto" },
    })
    expect(mockErpRun).toHaveBeenCalledWith({ input: { order_id: "o1" } })
  })

  it("still syncs ERP when the logistics workflow throws", async () => {
    mockIsCod.mockResolvedValue(true)
    mockLogisticsRun.mockRejectedValue(new Error("lock timeout"))
    await runCodOrderPlaced(container, "o1", logger)
    expect(logger.error).toHaveBeenCalled()
    expect(mockErpRun).toHaveBeenCalledTimes(1)
  })

  it("never throws when the ERP sync fails", async () => {
    mockIsCod.mockResolvedValue(true)
    mockErpRun.mockRejectedValue(new Error("down"))
    await expect(runCodOrderPlaced(container, "o1", logger)).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalled()
  })
})
