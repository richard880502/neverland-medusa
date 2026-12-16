import { randomBytes } from "node:crypto"
import sharp from "sharp"
import { compressImage, IMAGE_LIMITS } from "../compress-image"

// 每種圖片只準備一個產生器，測試讀起來就像一張情境清單
async function noiseJpeg(width: number, height: number, quality = 90): Promise<Buffer> {
  // 雜訊幾乎無從壓縮，做出來的檔案夠大，才能驗證縮小與品質設定真的生效
  const raw = randomBytes(width * height * 3)
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality })
    .toBuffer()
}

async function noisePng(width: number, height: number, channels: 3 | 4): Promise<Buffer> {
  const raw = randomBytes(width * height * channels)
  return sharp(raw, { raw: { width, height, channels } }).png().toBuffer()
}

// 亮度偏高的不透明 RGBA 圖：如果 flattening 把圖壓黑，平均亮度會掉到接近零
async function brightOpaqueRgbaPng(width: number, height: number): Promise<Buffer> {
  const noise = randomBytes(width * height * 4)
  const raw = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i += 1) {
    raw[i * 4] = 255 - (noise[i * 4] >> 2)
    raw[i * 4 + 1] = 255 - (noise[i * 4 + 1] >> 2)
    raw[i * 4 + 2] = 255 - (noise[i * 4 + 2] >> 2)
    raw[i * 4 + 3] = 255
  }
  return sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer()
}

// 平滑漸層在低品質時已經非常小，用來驗證「結果沒有比較小就回傳 null」
async function smoothJpeg(quality: number): Promise<Buffer> {
  const width = 240
  const height = 180
  const raw = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 3
      raw[at] = Math.round((x / width) * 255)
      raw[at + 1] = Math.round((y / height) * 255)
      raw[at + 2] = 128
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality }).toBuffer()
}

// 1x1 透明 GIF：compressImage 只處理 jpeg、png、webp，其他格式一律回傳 null
function transparentGif(): Buffer {
  return Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64")
}

function tinySvg(): Buffer {
  return Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\" />")
}

describe("compressImage", () => {
  it("長邊超過 2000 的 JPEG 會縮到 2000，且維持原本的長寬比", async () => {
    const input = await noiseJpeg(2400, 1600)
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    const meta = await sharp(result!.buffer).metadata()
    expect(meta.width).toBe(IMAGE_LIMITS.maxEdge)
    expect(meta.width! / meta.height!).toBeCloseTo(2400 / 1600, 2)
  })

  it("小於 2000 的照片不會被放大", async () => {
    const input = await noiseJpeg(800, 600)
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    const meta = await sharp(result!.buffer).metadata()
    expect(meta.width).toBe(800)
    expect(meta.height).toBe(600)
  })

  it("EXIF 方向 6 會交換寬高，輸出不再帶 EXIF", async () => {
    const input = await sharp(await noiseJpeg(1200, 600))
      .withMetadata({ orientation: 6 })
      .jpeg({ quality: 90 })
      .toBuffer()
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    const meta = await sharp(result!.buffer).metadata()
    expect(meta.width).toBe(600)
    expect(meta.height).toBe(1200)
    expect(meta.exif).toBeUndefined()
  })

  it("很小的照片只要帶 EXIF 就仍然輸出，而且輸出沒有 EXIF", async () => {
    const input = await sharp(await noiseJpeg(160, 120, 60))
      .withExif({ IFD0: { Copyright: "Neverland" } })
      .jpeg({ quality: 60 })
      .toBuffer()
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    const meta = await sharp(result!.buffer).metadata()
    expect(meta.exif).toBeUndefined()
  })

  it("Display P3 色彩描述檔會保留下來", async () => {
    const input = await sharp(await noiseJpeg(600, 400))
      .withIccProfile("p3")
      .jpeg({ quality: 90 })
      .toBuffer()
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    const meta = await sharp(result!.buffer).metadata()
    expect(meta.icc).toBeDefined()
  })

  it("不透明 PNG 會轉成 JPEG", async () => {
    const input = await noisePng(400, 300, 3)
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    expect(result!.mimetype).toBe("image/jpeg")
    expect(result!.extension).toBe(".jpg")
    const meta = await sharp(result!.buffer).metadata()
    expect(meta.format).toBe("jpeg")
  })

  it("不透明 RGBA PNG 不會被壓黑", async () => {
    const input = await brightOpaqueRgbaPng(200, 200)
    const result = await compressImage(input)
    expect(result).not.toBeNull()
    const { data } = await sharp(result!.buffer).raw().toBuffer({ resolveWithObject: true })
    let sum = 0
    for (let i = 0; i < data.length; i += 1) {
      sum += data[i]
    }
    expect(sum / data.length).toBeGreaterThan(100)
  })

  it("透明 PNG、GIF、SVG、文字與空緩衝區都回傳 null", async () => {
    expect(await compressImage(await noisePng(120, 120, 4))).toBeNull()
    expect(await compressImage(transparentGif())).toBeNull()
    expect(await compressImage(tinySvg())).toBeNull()
    expect(await compressImage(Buffer.from("這只是文字，不是圖片"))).toBeNull()
    expect(await compressImage(Buffer.alloc(0))).toBeNull()
  })

  it("已經很小的 JPEG 沒有 EXIF 時回傳 null", async () => {
    expect(await compressImage(await smoothJpeg(20))).toBeNull()
  })
})
