/**
 * WordPress 的 wpautop 簡化版：正式站的商品說明是 WordPress 原文，
 * 換行要靠 wpautop 變成 <p>／<br>。從 WooCommerce 搬來的 description_html
 * 沒經過這一步，直接顯示會把多行文字擠成一行。
 * 空行分段、段內單一換行變 <br />；本身就是區塊標籤（h1–h6、p、div、ul…）的段落不包 <p>。
 */
const BLOCK =
  /^<\/?(h[1-6]|p|div|ul|ol|li|table|thead|tbody|tr|td|th|blockquote|figure|hr|section|pre)\b/i

export function autop(html: string): string {
  if (!html) return ""
  const normalized = html.replace(/\r\n?/g, "\n")
  // 區塊標籤前後補空行，讓它們自成一段
  const spaced = normalized
    .replace(
      /(<(?:h[1-6]|p|div|ul|ol|table|blockquote|figure|section|pre)\b[^>]*>)/gi,
      "\n\n$1"
    )
    .replace(
      /(<\/(?:h[1-6]|p|div|ul|ol|table|blockquote|figure|section|pre)>)/gi,
      "$1\n\n"
    )
    .replace(/(<hr\b[^>]*>)/gi, "\n\n$1\n\n")

  return spaced
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (BLOCK.test(block)) {
        // 區塊內部（例如 h3 裡的多行）單一換行也要變 <br />
        return block.replace(/\n/g, "<br />\n")
      }
      return `<p>${block.replace(/\n/g, "<br />\n")}</p>`
    })
    .join("\n")
}
