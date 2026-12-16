import { heicToJpeg, isHeic, toJpegFilename } from "../heic-to-jpeg"

const fourcc = (value: string): Buffer => Buffer.from(value, "latin1")

// ftyp box：size(4) + "ftyp" + major(4) + minor version(4) + 相容 brand（每個 4 bytes）
const ftyp = (major: string, compatible: string[] = []): Buffer => {
  const body = Buffer.concat([
    fourcc("ftyp"),
    fourcc(major),
    Buffer.alloc(4),
    ...compatible.map((brand) => fourcc(brand)),
  ])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(4 + body.length)

  return Buffer.concat([size, body])
}

describe("isHeic", () => {
  it("主要 brand 是 heic", () => {
    expect(isHeic(ftyp("heic", ["mif1"]))).toBe(true)
  })

  it("主要 brand 是 mif1 但有 heic 相容 brand", () => {
    expect(isHeic(ftyp("mif1", ["heic"]))).toBe(true)
  })

  it("avif 即使有 heic 相容 brand 也不算 HEIC", () => {
    expect(isHeic(ftyp("avif", ["mif1", "heic"]))).toBe(false)
  })

  it("只有 mif1／msf1 不算 HEIC", () => {
    expect(isHeic(ftyp("mif1", ["msf1"]))).toBe(false)
  })

  it("JPEG 不算 HEIC", () => {
    expect(isHeic(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe(
      false
    )
  })

  it("空檔與過短的檔不拋錯", () => {
    expect(isHeic(Buffer.alloc(0))).toBe(false)
    expect(isHeic(Buffer.from([0x00, 0x00, 0x00, 0x08, 0xf4, 0x79]))).toBe(
      false
    )
  })
})

describe("toJpegFilename", () => {
  it.each([
    ["IMG_0001.heic", "IMG_0001.jpg"],
    ["IMG_0001.HEIF", "IMG_0001.jpg"],
    ["photo.png", "photo.jpg"],
    ["photo.webp", "photo.jpg"],
    ["photo.jpeg", "photo.jpg"],
    ["photo.JPEG", "photo.jpg"],
    ["photo.jpg", "photo.jpg"],
  ])("%s → %s", (input, expected) => {
    expect(toJpegFilename(input)).toBe(expected)
  })

  it("沒有副檔名就補上 .jpg", () => {
    expect(toJpegFilename("photo")).toBe("photo.jpg")
  })
})

describe("heicToJpeg", () => {
  it("不是 HEIC 的位元組會 reject", async () => {
    await expect(heicToJpeg(Buffer.from("definitely not a heic file"))).rejects.toThrow()
  })
})
