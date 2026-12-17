/**
 * Small strict allowlist HTML sanitizer for product descriptions
 * (`product.metadata.description_html`, imported from WordPress).
 *
 * Output only ever contains tags/attributes from the allowlists below, with
 * every attribute value re-escaped, so it is safe for dangerouslySetInnerHTML.
 * Pure string code (no DOM) so it runs in server components and in tests.
 */

import { isExternalHref } from "./external-link"

const VOID_TAGS = new Set(["br", "hr", "img"])

const ALLOWED_TAGS = new Set([
  "p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "b", "strong", "i", "em", "u",
  "s", "small", "sub", "sup", "span", "div", "a", "img", "table", "thead",
  "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col", "ul", "ol",
  "li", "hr", "figure", "figcaption", "blockquote",
])

/** Tags whose whole content is dropped, not just the tag. */
const DROP_CONTENT_TAGS = new Set([
  "script", "style", "iframe", "object", "embed", "noscript", "template",
  "svg", "math", "textarea", "title", "head", "select", "button", "form",
])

const GLOBAL_ATTRS = ["style"]
const TAG_ATTRS: Record<string, string[]> = {
  a: ["href", "title", "target"],
  img: ["src", "alt", "title", "width", "height"],
  td: ["colspan", "rowspan"],
  th: ["colspan", "rowspan", "scope"],
  col: ["span"],
  colgroup: ["span"],
  ol: ["start"],
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
}

const decodeEntities = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1].toLowerCase() === "x"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""
    }
    const named = NAMED_ENTITIES[body.toLowerCase()]
    return named === undefined ? match : named
  })

const escapeAttr = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")

/** Escape text that is not part of a tag, keeping existing entities intact. */
const escapeText = (text: string) =>
  text
    .replace(/&(?!(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);)/gi, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")

const safeUrl = (raw: string, protocols: RegExp): string | null => {
  // eslint-disable-next-line no-control-regex
  const url = decodeEntities(raw).replace(/[\u0000-\u001f\u007f\s]+/g, "")
  return protocols.test(url) ? url : null
}

const STYLE_RULES: Record<string, RegExp> = {
  "text-align": /^(left|right|center|justify)$/i,
  width: /^\d{1,4}(\.\d+)?(%|px)$/i,
  "border-collapse": /^(collapse|separate)$/i,
}

const sanitizeStyle = (raw: string): string | null => {
  const rules: string[] = []
  decodeEntities(raw)
    .split(";")
    .forEach((declaration) => {
      const index = declaration.indexOf(":")
      if (index < 0) {
        return
      }
      const name = declaration.slice(0, index).trim().toLowerCase()
      const value = declaration.slice(index + 1).trim()
      const rule = STYLE_RULES[name]
      if (rule && rule.test(value)) {
        rules.push(`${name}: ${value.toLowerCase()}`)
      }
    })
  return rules.length ? rules.join("; ") : null
}

const ATTR_PATTERN = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

const sanitizeAttrs = (tag: string, rawAttrs: string): string => {
  const allowed = GLOBAL_ATTRS.concat(TAG_ATTRS[tag] ?? [])
  const seen: Record<string, boolean> = {}
  const out: string[] = []
  let opensNewWindow = false
  let acceptedHref: string | null = null
  let match: RegExpExecArray | null

  ATTR_PATTERN.lastIndex = 0
  while ((match = ATTR_PATTERN.exec(rawAttrs))) {
    const name = match[1].toLowerCase()
    const raw = match[2] ?? match[3] ?? match[4] ?? ""
    if (allowed.indexOf(name) < 0 || seen[name]) {
      continue
    }

    let value: string | null = null
    if (name === "href") {
      value = safeUrl(raw, /^https?:\/\//i)
    } else if (name === "src") {
      value = safeUrl(raw, /^https:\/\//i)
    } else if (name === "style") {
      value = sanitizeStyle(raw)
    } else if (name === "target") {
      opensNewWindow = decodeEntities(raw).trim().toLowerCase() === "_blank"
      value = opensNewWindow ? "_blank" : null
    } else if (
      ["width", "height", "colspan", "rowspan", "span", "start"].indexOf(name) >= 0
    ) {
      value = /^\d{1,4}$/.test(raw.trim()) ? raw.trim() : null
    } else if (name === "scope") {
      value = /^(row|col|rowgroup|colgroup)$/i.test(raw.trim())
        ? raw.trim().toLowerCase()
        : null
    } else {
      value = decodeEntities(raw)
    }

    if (value !== null) {
      seen[name] = true
      if (tag === "a" && name === "href") {
        acceptedHref = value
      }
      out.push(`${name}="${escapeAttr(value)}"`)
    }
  }

  // 外站連結（例如商品說明裡包著圖片的 Instagram 連結）一律開新分頁，
  // 顧客才不會離開商店；原本就寫了 target="_blank" 的照舊。
  if (
    tag === "a" &&
    acceptedHref !== null &&
    isExternalHref(acceptedHref) &&
    !opensNewWindow
  ) {
    opensNewWindow = true
    out.push('target="_blank"')
  }

  if (tag === "a" && opensNewWindow) {
    out.push('rel="noopener noreferrer"')
  }
  if (tag === "img") {
    out.push('loading="lazy"')
  }
  return out.length ? ` ${out.join(" ")}` : ""
}

const TOKEN_PATTERN =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[!?][^>]*>|<\/([a-zA-Z][a-zA-Z0-9]*)[^>]*>|<([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g

export function sanitizeHtml(input: string | null | undefined): string {
  if (!input || typeof input !== "string") {
    return ""
  }

  let out = ""
  const stack: string[] = []
  let last = 0
  let dropUntil: string | null = null
  let match: RegExpExecArray | null

  TOKEN_PATTERN.lastIndex = 0
  while ((match = TOKEN_PATTERN.exec(input))) {
    const text = input.slice(last, match.index)
    last = match.index + match[0].length
    if (!dropUntil) {
      out += escapeText(text)
    }

    const closeName = match[1]?.toLowerCase()
    const openName = match[2]?.toLowerCase()

    if (dropUntil) {
      if (closeName === dropUntil) {
        dropUntil = null
      }
      continue
    }

    if (openName) {
      if (DROP_CONTENT_TAGS.has(openName)) {
        if (!/\/\s*$/.test(match[3] ?? "")) {
          dropUntil = openName
        }
        continue
      }
      if (!ALLOWED_TAGS.has(openName)) {
        continue
      }
      out += `<${openName}${sanitizeAttrs(openName, match[3] ?? "")}>`
      if (!VOID_TAGS.has(openName)) {
        stack.push(openName)
      }
    } else if (closeName) {
      if (!ALLOWED_TAGS.has(closeName) || VOID_TAGS.has(closeName)) {
        continue
      }
      const index = stack.lastIndexOf(closeName)
      if (index < 0) {
        continue
      }
      while (stack.length > index) {
        out += `</${stack.pop()}>`
      }
    }
  }

  if (!dropUntil) {
    out += escapeText(input.slice(last))
  }
  while (stack.length) {
    out += `</${stack.pop()}>`
  }
  return out.trim()
}
