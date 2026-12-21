// 商品圖除了原圖，另外存幾種寬度的 WebP，前台依版面寬度挑一張
// 寬度與畫質只在這裡改；前台 apps/storefront/src/lib/util/image-variants.ts 用到的寬度這裡一定要有
// 規則見 docs/product-images.md

import sharp from "sharp"

/**
 * 商品圖要產生的 WebP 寬度。不做 1600：母檔本身就是 1600 寬，
 * 同寬的 WebP 畫質 90 反而比母檔 JPEG 大，前台最大一級直接用母檔。
 */
export const IMAGE_VARIANT_WIDTHS = [600, 1200] as const

/** 商品圖 WebP 的畫質：服飾要看得到布紋，比一般網站的 75–80 高 */
export const IMAGE_VARIANT_WEBP_QUALITY = 90

const SOURCE_EXTENSION = /\.(jpe?g|png|webp)$/i
const VARIANT_SUFFIX = /\.w\d+\.webp$/i

/** 判斷 key 是否已經是縮圖 */
export function isVariantKey(key: string): boolean {
  return VARIANT_SUFFIX.test(key)
}

/** 產生指定寬度的縮圖 key，無法處理時回傳 null */
export function variantKey(key: string, width: number): string | null {
  if (isVariantKey(key) || !SOURCE_EXTENSION.test(key)) return null

  return key.replace(SOURCE_EXTENSION, `.w${width}.webp`)
}

/** 從公開網址還原 S3 key，無法解析時回傳 null */
export function keyFromUrl(url: string, fileUrl: string): string | null {
  const base = fileUrl.replace(/\/+$/, "") + "/"

  if (!url.startsWith(base)) return null

  const rest = url.slice(base.length).split(/[?#]/)[0]
  if (rest === "") return null

  try {
    return rest.split("/").map((part) => decodeURIComponent(part)).join("/")
  } catch {
    return null
  }
}

/** 依序產生所有預設寬度的 WebP 縮圖 */
export async function makeImageVariants(
  source: Buffer
): Promise<Array<{ width: number; buffer: Buffer }>> {
  const variants: Array<{ width: number; buffer: Buffer }> = []

  // 一次一張，避免同時解碼吃光記憶體
  for (const width of IMAGE_VARIANT_WIDTHS) {
    // rotate 依 EXIF 轉正
    // withoutEnlargement 原圖比較窄就不放大
    // keepIccProfile 保留 iPhone 的 Display P3 色彩（同 compress-image.ts）
    const buffer = await sharp(source)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .keepIccProfile()
      .webp({ quality: IMAGE_VARIANT_WEBP_QUALITY, smartSubsample: true })
      .toBuffer()

    variants.push({ width, buffer })
  }

  return variants
}
