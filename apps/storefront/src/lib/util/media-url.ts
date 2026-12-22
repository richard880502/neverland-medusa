// 商品圖的公開網址只寫在這裡；規則見 docs/product-images.md。
// 這個檔案不能 import 別的檔案：scripts/test-media-url.mjs 會用 node 直接載入。

const PRODUCTS_FOLDER = "neverland-products"
const OLD_PRODUCTS_FOLDER = "neverland-products-staging"

export const MEDIA_ORIGIN = "https://media.neverland-shop.com"
export const OLD_MEDIA_ORIGIN = "https://staging-media.neverland-shop.com"

/** 商品圖資料夾裡某個檔案的網址 */
export function mediaUrl(file: string): string {
  return `${MEDIA_ORIGIN}/${PRODUCTS_FOLDER}/${file}`
}

/** 改名前的商品圖網址換成新網址；其他網址原樣回傳 */
export function currentMediaUrl(url: string): string {
  const oldPrefix = `${OLD_MEDIA_ORIGIN}/${OLD_PRODUCTS_FOLDER}/`
  if (!url.startsWith(oldPrefix)) return url

  return mediaUrl(url.slice(oldPrefix.length))
}
