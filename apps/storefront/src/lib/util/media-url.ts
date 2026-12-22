const PRODUCTS_FOLDER = "neverland-products"
const OLD_PRODUCTS_FOLDER = "neverland-products-staging"

export const MEDIA_ORIGIN = "https://media.neverland-shop.com"
export const OLD_MEDIA_ORIGIN = "https://staging-media.neverland-shop.com"

export function mediaUrl(file: string): string {
  return `${MEDIA_ORIGIN}/${PRODUCTS_FOLDER}/${file}`
}

export function currentMediaUrl(url: string): string {
  const oldPrefix = `${OLD_MEDIA_ORIGIN}/${OLD_PRODUCTS_FOLDER}/`
  if (!url.startsWith(oldPrefix)) return url

  return mediaUrl(url.slice(oldPrefix.length))
}
