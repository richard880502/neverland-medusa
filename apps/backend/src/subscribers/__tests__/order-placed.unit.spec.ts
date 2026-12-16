import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import orderPlacedHandler from "../order-placed"

const mockAssignCode = jest.fn()
const mockAdminEmail = jest.fn()
const mockConfirmationEmail = jest.fn()
const mockAwaitPaymentEmail = jest.fn()

jest.mock("../../workflows/assign-order-code", () => ({
  assignOrderCodeWorkflow: () => ({ run: mockAssignCode }),
}))

jest.mock("../../workflows/notify-admin-of-new-order", () => ({
  notifyAdminOfNewOrderWorkflow: () => ({ run: mockAdminEmail }),
}))

jest.mock("../../workflows/send-order-confirmation", () => ({
  sendOrderConfirmationWorkflow: () => ({ run: mockConfirmationEmail }),
}))

jest.mock("../../workflows/send-await-payment-email", () => ({
  sendAwaitPaymentEmailWorkflow: () => ({ run: mockAwaitPaymentEmail }),
}))

const orderId = "order_example"
const orderCode = "NL20261210-ABC234"
const createNotifications = jest.fn()
const warn = jest.fn()
const error = jest.fn()
const graph = jest.fn()
const listPaymentSessions = jest.fn()

const dependencies = {
  [Modules.NOTIFICATION]: { createNotifications },
  [Modules.PAYMENT]: { listPaymentSessions },
  [ContainerRegistrationKeys.QUERY]: { graph },
  [ContainerRegistrationKeys.LOGGER]: { warn, error },
}

const args = {
  event: { name: "order.placed", data: { id: orderId } },
  container: {
    resolve: (key: keyof typeof dependencies) => dependencies[key],
  },
} as unknown as Parameters<typeof orderPlacedHandler>[0]

beforeEach(() => {
  jest.resetAllMocks()
  mockAssignCode.mockResolvedValue({ result: orderCode })
  graph.mockResolvedValue({ data: [{ payment_collection_id: "pay_col_example" }] })
  listPaymentSessions.mockResolvedValue([])
})

it("creates the admin feed notification before attempting SMTP, including for unpaid orders", async () => {
  listPaymentSessions.mockResolvedValue([{ data: { ecpay_payment_info: {} } }])
  mockAdminEmail.mockRejectedValue(new Error("SMTP timeout"))

  await orderPlacedHandler(args)

  expect(createNotifications).toHaveBeenCalledTimes(1)
  expect(createNotifications).toHaveBeenCalledWith({
    to: "",
    channel: "feed",
    template: "admin-ui",
    trigger_type: "order.placed",
    resource_id: orderId,
    resource_type: "order",
    idempotency_key: `new-order-feed:${orderId}`,
    data: {
      title: "新訂單成立",
      description: expect.stringContaining(orderCode),
    },
  })
  expect(createNotifications.mock.invocationCallOrder[0]).toBeLessThan(
    mockAdminEmail.mock.invocationCallOrder[0]
  )
  expect(mockAwaitPaymentEmail).toHaveBeenCalledWith({ input: { id: orderId } })
})

it("continues to send emails if creating the feed notification fails", async () => {
  createNotifications.mockRejectedValue(new Error("Feed unavailable"))

  await orderPlacedHandler(args)

  expect(warn).toHaveBeenCalledWith(expect.stringContaining("Feed unavailable"))
  expect(mockAdminEmail).toHaveBeenCalledWith({
    input: { id: orderId, isAwaitingPayment: false },
  })
  expect(mockConfirmationEmail).toHaveBeenCalledWith({ input: { id: orderId } })
})

it("sends the customer email before the admin alert", async () => {
  await orderPlacedHandler(args)

  expect(mockConfirmationEmail.mock.invocationCallOrder[0]).toBeLessThan(
    mockAdminEmail.mock.invocationCallOrder[0]
  )
})

it("still alerts the admin when the customer email cannot be recorded", async () => {
  mockConfirmationEmail.mockRejectedValue(new Error("Database unavailable"))

  await orderPlacedHandler(args)

  expect(error).toHaveBeenCalledWith(
    expect.stringContaining("Database unavailable")
  )
  expect(mockAdminEmail).toHaveBeenCalledTimes(1)
})
