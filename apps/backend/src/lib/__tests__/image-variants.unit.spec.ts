import sharp from "sharp"
import {
  IMAGE_VARIANT_WIDTHS,
  isVariantKey,
  keyFromUrl,
  makeImageVariants,
  variantKey,
} from "../image-variants"

const FILE_URL = "https://media.example.com/products"

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#5a6b7c" } })
    .jpeg()
    .toBuffer()

describe("variantKey", () => {
  it("puts the width before a .webp extension, keeping the folder", () => {
    expect(variantKey("migrated/ab/foo-01ABC.jpg", 600)).toBe("migrated/ab/foo-01ABC.w600.webp")
    expect(variantKey("bar.JPEG", 1200)).toBe("bar.w1200.webp")
    expect(variantKey("logo.png", 1600)).toBe("logo.w1600.webp")
  })

  it("skips formats we do not convert and copies that are already variants", () => {
    expect(variantKey("photo.heic", 600)).toBeNull()
    expect(variantKey("anim.gif", 600)).toBeNull()
    expect(variantKey("foo.w600.webp", 1200)).toBeNull()
    expect(isVariantKey("foo.w1600.webp")).toBe(true)
    expect(isVariantKey("foo.webp")).toBe(false)
  })
})

describe("keyFromUrl", () => {
  it("returns the decoded key of a URL in our bucket", () => {
    expect(keyFromUrl(`${FILE_URL}/%E7%89%9B%E4%BB%94%E8%A4%B2-01ABC.jpg`, FILE_URL)).toBe(
      "牛仔褲-01ABC.jpg"
    )
    expect(keyFromUrl(`${FILE_URL}/migrated/05/x.jpg?v=2`, `${FILE_URL}/`)).toBe("migrated/05/x.jpg")
  })

  it("returns null for other hosts, the bare bucket URL and broken encoding", () => {
    expect(keyFromUrl("https://other.example.com/products/x.jpg", FILE_URL)).toBeNull()
    expect(keyFromUrl(`${FILE_URL}/`, FILE_URL)).toBeNull()
    expect(keyFromUrl(`${FILE_URL}/bad%E0%A4%A.jpg`, FILE_URL)).toBeNull()
  })
})

describe("makeImageVariants", () => {
  it("makes one WebP per width", async () => {
    const variants = await makeImageVariants(await photo(2000, 2500))

    expect(variants.map((variant) => variant.width)).toEqual([...IMAGE_VARIANT_WIDTHS])
    for (const variant of variants) {
      const meta = await sharp(variant.buffer).metadata()
      expect(meta.format).toBe("webp")
      expect(meta.width).toBe(variant.width)
      expect(meta.height).toBe(Math.round((variant.width * 2500) / 2000))
    }
  })

  it("never enlarges a photo narrower than the target width", async () => {
    const variants = await makeImageVariants(await photo(800, 1000))
    const widths = await Promise.all(
      variants.map(async (variant) => (await sharp(variant.buffer).metadata()).width)
    )

    expect(widths).toEqual([600, 800, 800])
  })
})
