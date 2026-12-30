import {
  EARLY_NOTIFICATION_RETRY_DELAYS_MS,
  lookupWithRetry,
} from "../lib/early-notification"

describe("lookupWithRetry", () => {
  it("returns at once without waiting when the first lookup finds the record", async () => {
    const sleep = jest.fn(async () => undefined)
    const lookup = jest.fn(async () => ({ id: "lo_1" }))

    await expect(lookupWithRetry(lookup, [300, 700], sleep)).resolves.toEqual({
      id: "lo_1",
    })
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it("finds a record that is written while it waits", async () => {
    const sleep = jest.fn(async () => undefined)
    const lookup = jest
      .fn<Promise<{ id: string } | null>, []>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "lo_1" })

    await expect(
      lookupWithRetry(lookup, [300, 700, 1500], sleep)
    ).resolves.toEqual({ id: "lo_1" })
    expect(lookup).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls).toEqual([[300], [700]])
  })

  it("gives up with null after every delay has been used", async () => {
    const sleep = jest.fn(async () => undefined)
    const lookup = jest.fn(async () => null)

    await expect(
      lookupWithRetry(lookup, [300, 700, 1500], sleep)
    ).resolves.toBeNull()
    expect(lookup).toHaveBeenCalledTimes(4)
    expect(sleep.mock.calls).toEqual([[300], [700], [1500]])
  })

  it("keeps the total wait short enough for a webhook handler", () => {
    const total = EARLY_NOTIFICATION_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0)

    expect(total).toBeLessThanOrEqual(5000)
  })
})
