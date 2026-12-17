import { randomBytes } from "node:crypto"

import type { Logger } from "@medusajs/framework/types"
import sharp from "sharp"

import { prepareImage, type ImageFile } from "../prepare-image"

const noise = (channels: 3 | 4) =>
  sharp(randomBytes(300 * 300 * channels), {
    raw: { width: 300, height: 300, channels },
  })

const fileOf = (
  filename: string,
  mimeType: string,
  buffer: Buffer
): ImageFile => ({ filename, mimeType, buffer })

describe("prepareImage", () => {
  const info = jest.fn()
  const warn = jest.fn()
  const logger = { info, warn } as unknown as Logger

  beforeEach(() => jest.clearAllMocks())

  it("不透明的 PNG 換成比較小的 JPEG，不改動傳進來的物件", async () => {
    const file = fileOf("a.png", "image/png", await noise(3).png().toBuffer())
    const before = { ...file }

    const result = await prepareImage(file, logger)

    expect(result).toMatchObject({ filename: "a.jpg", mimeType: "image/jpeg" })
    expect(result.buffer.length).toBeLessThan(file.buffer.length)
    expect(file).toEqual(before)
  })

  it("透明 PNG 和不是圖片的檔案原樣傳回", async () => {
    const transparent = fileOf("a.png", "image/png", await noise(4).png().toBuffer())
    const text = fileOf("a.csv", "text/csv", Buffer.from("sku,price"))

    expect(await prepareImage(transparent, logger)).toBe(transparent)
    expect(await prepareImage(text, logger)).toBe(text)
    expect(warn).not.toHaveBeenCalled()
  })

  it("損壞的 JPEG 壓縮失敗時保留原檔，只記警告", async () => {
    const whole = await noise(3).jpeg({ quality: 95 }).toBuffer()
    const broken = fileOf("a.jpg", "image/jpeg", whole.subarray(0, 700))

    expect(await prepareImage(broken, logger)).toBe(broken)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it("轉不出來的 HEIC 往外丟", async () => {
    const forged = Buffer.concat([
      Buffer.from([0, 0, 0, 0x18]),
      Buffer.from("ftypheic"),
      Buffer.alloc(64),
    ])

    await expect(
      prepareImage(fileOf("a.heic", "image/heic", forged), logger)
    ).rejects.toThrow()
  })

  it("每個檔案只記一行，而且不含檔名", async () => {
    const photo = await noise(3).jpeg({ quality: 95 }).toBuffer()

    await prepareImage(fileOf("客人姓名.JPG", "image/jpeg", photo), logger)

    expect(info).toHaveBeenCalledTimes(1)
    expect(info.mock.calls[0][0]).toMatch(/^\[image\] \.JPG，\d+ → \d+ bytes$/)
  })
})
