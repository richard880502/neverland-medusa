import { randomBytes } from "node:crypto"

import { Modules } from "@medusajs/framework/utils"
import sharp from "sharp"

import * as safeFetch from "../../src/modules/neverland-mcp/lib/ssrf-safe-fetch"
import { attachProductMediaWorkflow } from "../../src/workflows/neverland-mcp/attach-product-media"
import { httpSuite, seedStore } from "../helpers/store"

// 下載本身（含 SSRF 防護）有自己的單元測試，這裡換成固定的圖片
jest.mock("../../src/modules/neverland-mcp/lib/ssrf-safe-fetch", () => ({
  ...jest.requireActual("../../src/modules/neverland-mcp/lib/ssrf-safe-fetch"),
  fetchImageSafely: jest.fn(),
}))

type StoredFile = { filename: string; mimeType: string; content: string }

httpSuite(({ getContainer }) => {
  beforeAll(async () => {
    await seedStore(getContainer())
  })

  it("MCP 加的圖片存檔前也會縮小，商品換成新圖", async () => {
    const photo = await sharp(randomBytes(2400 * 3000 * 3), {
      raw: { width: 2400, height: 3000, channels: 3 },
    })
      .jpeg({ quality: 95 })
      .toBuffer()
    jest.mocked(safeFetch.fetchImageSafely).mockResolvedValue({
      ok: true,
      buffer: photo,
      mime: "image/jpeg",
      filename: "photo.jpg",
    })

    const stored: StoredFile[] = []
    jest
      .spyOn(getContainer().resolve(Modules.FILE), "createFiles")
      .mockImplementation((async (files: StoredFile[]) => {
        stored.push(...files)
        return files.map((_, i) => ({ id: `file_${i}`, url: `https://cdn.test/${i}.jpg` }))
      }) as never)

    const products = getContainer().resolve(Modules.PRODUCT)
    const [product] = await products.listProducts({}, { take: 1 })

    const { result } = await attachProductMediaWorkflow(getContainer()).run({
      input: {
        batch_id: "batch-compress",
        connection_id: "conn-test",
        user_id: "user-test",
        product_id: product.id,
        image_urls: ["https://example.com/a.jpg", "https://example.com/b.jpg"],
      },
    })

    expect(result).toMatchObject({ status: "completed", attached_count: 2, errors: [] })
    expect(stored).toHaveLength(2)
    for (const file of stored) {
      const content = Buffer.from(file.content, "base64")
      const { width, height } = await sharp(content).metadata()
      expect([width, height]).toEqual([1600, 2000])
      expect(content.length).toBeLessThan(photo.length)
      expect(file.mimeType).toBe("image/jpeg")
    }

    const updated = await products.retrieveProduct(product.id, { relations: ["images"] })
    expect(updated.images.map((image) => image.url).sort()).toEqual([
      "https://cdn.test/0.jpg",
      "https://cdn.test/1.jpg",
    ])
    jest.restoreAllMocks()
  })
})
