import { createHash } from "node:crypto"
import type { Logger } from "@medusajs/framework/types"

const put = jest.fn()
const createOriginalsArchive = jest.fn(() => ({ put }))

jest.mock("../media-bucket", () => ({
  createOriginalsArchive: () => createOriginalsArchive(),
}))

import { archiveOriginal, originalKey } from "../archive-original"

const logger = { warn: jest.fn() } as unknown as Logger & { warn: jest.Mock }

const file = (name: string, text: string, mimeType = "image/jpeg") => ({
  filename: name,
  mimeType,
  buffer: Buffer.from(text),
})

describe("originalKey", () => {
  it("is the SHA-256 of the processed file, so a public photo leads back to its original", () => {
    const processed = Buffer.from("processed photo")
    const hash = createHash("sha256").update(processed).digest("hex")

    expect(originalKey(processed, "IMG_0001.HEIC")).toBe(`${hash.slice(0, 2)}/${hash}.heic`)
  })

  it("drops extensions that are not plain letters and digits", () => {
    expect(originalKey(Buffer.from("x"), "photo.j p g")).not.toMatch(/\.\S*\s/)
    expect(originalKey(Buffer.from("x"), "no-extension")).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{64}$/)
    expect(originalKey(Buffer.from("x"), "a.toolongext")).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{64}$/)
  })
})

describe("archiveOriginal", () => {
  beforeEach(() => {
    put.mockReset()
    logger.warn.mockReset()
  })

  it("stores the untouched original under the processed file's hash", async () => {
    const original = file("IMG_1.HEIC", "camera bytes", "image/heic")
    const processed = file("IMG_1.jpg", "compressed bytes")

    await archiveOriginal(original, processed, logger)

    expect(put).toHaveBeenCalledWith(
      originalKey(processed.buffer, "IMG_1.HEIC"),
      original.buffer,
      "image/heic"
    )
  })

  it("does nothing when the upload was kept as is", async () => {
    const original = file("a.png", "same")

    await archiveOriginal(original, original, logger)

    expect(put).not.toHaveBeenCalled()
  })

  it("only warns when the archive fails, so the upload still goes through", async () => {
    put.mockRejectedValueOnce(new Error("bucket offline"))

    await expect(
      archiveOriginal(file("b.jpg", "orig"), file("b.jpg", "small"), logger)
    ).resolves.toBeUndefined()
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(String(logger.warn.mock.calls[0][0])).not.toContain("b.jpg")
  })
})
