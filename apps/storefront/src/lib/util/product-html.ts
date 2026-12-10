import { sanitizeHtml } from "@lib/util/sanitize-html"
import { autop } from "@lib/util/autop"

/** 商品介紹（右欄）：WooCommerce 說明換行後拿掉圖片與空段落 */
export function buildIntroHtml(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) {
    return null
  }
  const withoutImages = sanitizeHtml(autop(raw)).replace(/<img\b[^>]*>/gi, "")
  const withoutEmptyParagraphs = withoutImages
    .replace(/<p[^>]*>(?:\s|&nbsp;| )*<\/p>/gi, "")
    .trim()
  return withoutEmptyParagraphs || null
}

/** 描述分頁：完整說明（含圖片），換行照 WordPress */
export function buildDescriptionHtml(raw: unknown): string | undefined {
  return typeof raw === "string" ? sanitizeHtml(autop(raw)) : undefined
}
