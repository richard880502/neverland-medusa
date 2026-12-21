import type { Logger } from "@medusajs/framework/types"
import sharp from "sharp"
import { ensureImageVariants } from "../ensure-image-variants"
import type { MediaBucket } from "../media-bucket"

const FILE_URL = "https://media.example.com/products"

const photo = () =>
  sharp({ create: { width: 900, height: 1125, channels: 3, background: "#334455" } })
    .jpeg()
    .toBuffer()

// 用記憶體模擬儲存桶，記下寫入了哪些檔案
const fakeBucket = (files: Record<string, Buffer>) => {
  const store = new Map(Object.entries(files))
  const bucket: MediaBucket = {
    fileUrl: FILE_URL,
    listKeys: async () => new Set(store.keys()),
    getObject: async (key) => {
      const body = store.get(key)
      if (!body) throw new Error("not found")
      return body
    },
    putObject: async (key, body) => {
      store.set(key, body)
    },
  }
  return { bucket, store }
}

const logger = { warn: jest.fn(), info: jest.fn() } as unknown as Logger

describe("ensureImageVariants", () => {
  it("creates the missing copies and leaves finished photos alone", async () => {
    const source = await photo()
    const { bucket, store } = fakeBucket({
      "a.jpg": source,
      "done.jpg": source,
      "done.w600.webp": Buffer.from("x"),
      "done.w1200.webp": Buffer.from("x"),
      "done.w1600.webp": Buffer.from("x"),
    })

    const result = await ensureImageVariants({
      urls: [
        `${FILE_URL}/a.jpg`,
        `${FILE_URL}/a.jpg`,
        `${FILE_URL}/done.jpg`,
        `${FILE_URL}/gone.jpg`,
        "https://elsewhere.example.com/b.jpg",
        null,
      ],
      bucket,
      logger,
    })

    expect(result).toEqual({ created: 1, failed: 0, pending: 0, missingSource: 1 })
    expect([...store.keys()].filter((key) => key.startsWith("a."))).toEqual([
      "a.jpg",
      "a.w600.webp",
      "a.w1200.webp",
      "a.w1600.webp",
    ])
    expect(store.get("done.w600.webp")?.toString()).toBe("x")
  })

  it("handles at most `limit` photos per run and reports the rest as pending", async () => {
    const source = await photo()
    const { bucket } = fakeBucket({ "1.jpg": source, "2.jpg": source, "3.jpg": source })
    const urls = ["1.jpg", "2.jpg", "3.jpg"].map((key) => `${FILE_URL}/${key}`)

    expect(await ensureImageVariants({ urls, bucket, logger, limit: 2 })).toMatchObject({
      created: 2,
      pending: 1,
    })
    expect(await ensureImageVariants({ urls, bucket, logger, limit: 2 })).toMatchObject({
      created: 1,
      pending: 0,
    })
  })

  it("counts a broken photo as failed once and skips it on later runs", async () => {
    const { bucket } = fakeBucket({ "broken.jpg": Buffer.from("not an image") })
    const failedKeys = new Set<string>()
    const urls = [`${FILE_URL}/broken.jpg`]

    expect(await ensureImageVariants({ urls, bucket, logger, failedKeys })).toMatchObject({
      created: 0,
      failed: 1,
    })
    expect(failedKeys.has("broken.jpg")).toBe(true)
    expect(await ensureImageVariants({ urls, bucket, logger, failedKeys })).toMatchObject({
      created: 0,
      failed: 0,
      pending: 0,
    })
  })
})
