/**
 * Plasmic Studio 裡存的圖片網址（Logo、首頁橫幅、新品圖）是當初從正式站
 * neverland-shop.com/wp-content 複製進去的，有的還經過 i0.wp.com。網域切到
 * 這個前台後那些網址就不存在了，所以元件在顯示前先換成 Medusa 儲存的同一張圖。
 * 不在對照表裡的網址原樣回傳。
 */
const LEGACY_UPLOADS: Record<string, string> = {
  "2024/08/1212-scaled.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/1212-scaled-01M9ER0GXA9NM9KGZ8B1YY0GK8.jpg",
  "2025/11/Square-Denim-Jacket08.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/Square-Denim-Jacket08-01M9ER0JDPBEHVA1M7WCDNTSB2.jpg",
  "2026/03/Neverland-Summer-New-Arrival.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Summer-New-Arrival-01M9ER0NV5SQZTYP6AQK8Y06MM.jpg",
  "2026/03/cropped-Logo-1.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/cropped-Logo-1-01M9ER0Q5HA6GT31Q71TAZTY4Y.jpg",
  "2026/04/Neverland-SEED-CAP5-scaled.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-SEED-CAP5-scaled-01M9ER0RKAJB620PF3Y3ZW2B4S.jpg",
  "2026/05/Neverland-Rivet-Suit-Pants6-scaled.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Rivet-Suit-Pants6-scaled-01M9ER0TVTPNDGNWMFT571WZ01.jpg",
  "2026/07/Neverland-Apple-tee-9.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/Neverland-Apple-tee-9-01M9ER0W5Z3WCXTKBSB61A65CV.jpg",
  "2026/10/Short-Cut-Shirt15-scaled.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/Short-Cut-Shirt15-scaled-01M9DBWFMG3W5XFNT4YNV5EKHK.jpg",
  "2026/11/2323-scaled.jpg":
    "https://staging-media.neverland-shop.com/neverland-products-staging/2323-scaled-01M9ER0XVDDVWY35ZZV2MEA1H3.jpg",
}

const LEGACY_UPLOAD_RE =
  /^https?:\/\/(?:i\d\.wp\.com\/)?(?:www\.)?neverland-shop\.com\/wp-content\/uploads\/([^?#]+)/

export function legacyImageUrl<T extends string | undefined | null>(url: T): T {
  if (!url) return url
  const match = LEGACY_UPLOAD_RE.exec(url)
  if (!match) return url
  return (LEGACY_UPLOADS[decodeURIComponent(match[1])] ?? url) as T
}
