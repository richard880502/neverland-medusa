import { sanitizeHtml } from "@lib/util/sanitize-html"
import { autop } from "@lib/util/autop"

// 正式站（WooCommerce）的商品頁用一段 JS 把「描述」分頁開頭到第一張圖片
// （img／video／iframe）之前的內容搬到右欄，分頁只留下第一張圖片以後的部分。
// 這裡用同樣的切點，在伺服器端把說明拆成右欄介紹與分頁內容，兩邊不會重複。

const MEDIA = /<(?:img|video|iframe)\b/i
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
])

type SplitDescription = {
  /** 第一張圖片之前的部分（已補上結束標籤） */
  intro: string
  /** 第一張圖片開始的部分（已補回被切開的外層開始標籤） */
  rest: string
}

/**
 * 在第一個 img／video／iframe 前切開 HTML，像 DOM Range.extractContents 一樣
 * 處理被切到一半的外層元素：前段補上結束標籤、後段重新打開同樣的標籤。
 */
function splitAtFirstMedia(html: string): SplitDescription {
  const match = MEDIA.exec(html)
  if (!match) {
    return { intro: html, rest: "" }
  }
  const cut = match.index
  const open: { name: string; tag: string }[] = []
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(html)) && m.index < cut) {
    const name = m[2].toLowerCase()
    if (VOID_TAGS.has(name) || m[3] === "/") continue
    if (m[1] === "/") {
      const at = open.map((o) => o.name).lastIndexOf(name)
      if (at !== -1) open.splice(at)
    } else {
      open.push({ name, tag: m[0] })
    }
  }
  const closing = [...open]
    .reverse()
    .map((o) => `</${o.name}>`)
    .join("")
  const reopening = open.map((o) => o.tag).join("")
  return {
    intro: html.slice(0, cut) + closing,
    rest: reopening + html.slice(cut),
  }
}

/** 沒有文字也沒有圖片的段落或標題（只剩空格、&nbsp;、換行或空的行內標籤） */
const EMPTY_BLOCK =
  /<(p|h[1-6])\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>|<\/?(?:a|b|strong|em|span)\b[^>]*>)*<\/\1>/gi

/** 拿掉空白段落：上架時多按的 Enter、舊網站留下的 &nbsp;，都不該變成頁面上的空白 */
function dropEmptyBlocks(html: string): string {
  return html.replace(EMPTY_BLOCK, "").trim()
}

function hasText(html: string): boolean {
  return (
    html
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim().length > 0
  )
}

function splitDescription(raw: unknown): SplitDescription | null {
  if (typeof raw !== "string" || !raw.trim()) {
    return null
  }
  return splitAtFirstMedia(sanitizeHtml(autop(raw)))
}

/** 商品介紹（右欄）：說明開頭到第一張圖片之前的文字 */
export function buildIntroHtml(raw: unknown): string | null {
  const parts = splitDescription(raw)
  if (!parts || !hasText(parts.intro)) {
    return null
  }
  return dropEmptyBlocks(parts.intro) || null
}

/**
 * 描述分頁：右欄已經顯示的文字不再重複，只留第一張圖片以後的內容；
 * 說明開頭沒有文字（直接是圖片）時就是完整說明。
 */
export function buildDescriptionHtml(raw: unknown): string | undefined {
  const parts = splitDescription(raw)
  if (!parts) {
    return typeof raw === "string" ? raw : undefined
  }
  if (!hasText(parts.intro)) {
    return dropEmptyBlocks(parts.intro + parts.rest)
  }
  return dropEmptyBlocks(parts.rest)
}

/** 價格下方的短說明；內容全是空白時回傳空字串，頁面就不顯示這一塊 */
export function buildShortDescriptionHtml(raw: unknown): string {
  return typeof raw === "string" ? dropEmptyBlocks(sanitizeHtml(raw)) : ""
}
