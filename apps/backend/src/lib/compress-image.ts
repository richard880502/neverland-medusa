import sharp from "sharp"

// 全站調整圖片尺寸與品質的唯一入口，要改數值只需要改這裡
export const IMAGE_LIMITS = { maxEdge: 2000, jpegQuality: 82 } as const

export type CompressedImage = {
  buffer: Buffer
  mimetype: "image/jpeg"
  extension: ".jpg"
}

// 只處理這三種來源格式，其他一律保留原檔
const SUPPORTED_FORMATS: readonly string[] = ["jpeg", "png", "webp"]

export async function compressImage(input: Buffer): Promise<CompressedImage | null> {
  // sharp 遇到空檔會直接拋錯，不會走到下面的 catch
  if (input.length === 0) return null

  // 格式只從位元組判斷，不看檔名，也不看上傳時宣告的 mimetype
  const metadata = await sharp(input)
    .metadata()
    .catch(() => undefined)

  // 真的讀不出來的資料（損壞的檔、pdf、csv、純文字）保留原檔，由上層決定怎麼處理
  if (metadata === undefined) {
    return null
  }

  // svg、gif、avif 這些 sharp 讀得出來，但不在支援清單裡，同樣保留原檔
  if (metadata.format === undefined || !SUPPORTED_FORMATS.includes(metadata.format)) {
    return null
  }

  // 動圖只留第一格會失去意義，保留原檔
  if ((metadata.pages ?? 1) > 1) {
    return null
  }

  // 有真正透明像素的圖（例如去背的 png）轉成 JPEG 會變成黑底，保留原檔
  if (metadata.hasAlpha && !(await sharp(input).stats()).isOpaque) {
    return null
  }

  const hasExif = metadata.exif !== undefined

  // 輸出選 JPEG 而不是 WebP：訂單確認信會附上這些圖片，
  // 有些郵件程式無法顯示 WebP，只有 JPEG 一定看得到
  let pipeline = sharp(input)

  // 依 EXIF 的標記把照片轉正，轉正之後就不再保留 EXIF
  pipeline = pipeline.rotate()

  // 只在超過上限時縮小，不會把小圖放大
  pipeline = pipeline.resize({
    width: IMAGE_LIMITS.maxEdge,
    height: IMAGE_LIMITS.maxEdge,
    fit: "inside",
    withoutEnlargement: true,
  })

  // 保留 ICC 色彩描述檔：iPhone 拍起來的圖是 Display P3，
  // 丟掉之後在寬色域螢幕上會看起來灰灰的、不自然
  pipeline = pipeline.keepIccProfile()

  // 不透明的 png 或 webp 雖然沒有真正透明的像素，但仍帶著 alpha 通道，
  // 直接輸出會被填成黑色，所以先壓平在白色背景上
  if (metadata.hasAlpha) {
    pipeline = pipeline.flatten({ background: "#ffffff" })
  }

  // 不寫入 EXIF：原始檔案裡可能有拍攝者的 GPS 位置，不能跟著公開檔案一起外流
  pipeline = pipeline.jpeg({ quality: IMAGE_LIMITS.jpegQuality, mozjpeg: true })

  // 轉檔階段的錯誤代表檔案本身真的壞了，往外丟給呼叫端決定怎麼回應
  const buffer = await pipeline.toBuffer()

  // 壓完沒有比較小就保留原檔；但原檔帶 EXIF 時一定回傳結果，
  // 寧可多佔一點空間，也不能讓 GPS 位置留在公開的檔案裡
  if (buffer.length >= input.length && !hasExif) {
    return null
  }

  return { buffer, mimetype: "image/jpeg", extension: ".jpg" }
}
