// 把商品說明整理成給搜尋引擎的文字：Google 商品清單、頁面說明、結構化資料、
// markdown 商品頁都用這一份。店家在「商品描述（含圖片）」寫一行
// 「顏色：黑、灰｜圖案：格紋｜材質：100% 棉」，這裡就能分別讀出來。
// 不 import 任何檔案，scripts/test-product-text.mjs 才能直接載入。

export type ProductText = {
  title: string
  subtitle?: string | null
  options?: { values?: { value: string }[] | null }[] | null
  description?: string | null
  metadata?: Record<string, unknown> | null
}
export type ProductAttribute = "color" | "pattern" | "material"

const MAX_DESCRIPTION = 5000
const MAX_SHOPPING_TITLE = 150
const MAX_ATTRIBUTE = 100
const MAX_VALUES = 3

// 不是文字也不是數字的符號。tsconfig 的 target 不收 /…/u 寫法，所以用 RegExp 組
const SYMBOL = "[^\\p{L}\\p{N}]"
// 從這一行開始是每件商品都一樣的內容，不送
const CARE_HEADING = new RegExp(`^${SYMBOL}{0,3}(洗滌建議|洗滌方式|提醒事項|注意事項)`, "u")
// Google 不收說明裡的價格、運費和等待時間
const STOCK_OR_PROMO = /預購|現貨|免運|全店|滿額|price\s*[:：]/i

// 名稱開頭的《NEVERLAND 》這類品牌標記
const BRAND_MARK = /^《[^》]*》/
// 選項名稱裡寫給客人看的備註，例如「紅套裝（上下身不同尺寸請留下備註）」
const BUYER_NOTE = /[（(][^（()）]*備註[^（()）]*[)）]/g

const SET = "套裝"

const LABELS: Record<ProductAttribute, string> = {
  color: "顏色|颜色|colou?r",
  pattern: "圖案|图案|pattern",
  material: "材質|材质|面料|fabric|material",
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
}

const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      try {
        return String.fromCodePoint(code)
      } catch {
        return ""
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match
  })

const toLines = (html: string) =>
  decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/?(p|div|br|li|ul|ol|h[1-6]|table|tbody|thead|tr)\b[^>]*>/gi, "\n")
      .replace(/<\/?t[dh]\b[^>]*>/gi, " ")
      .replace(/<[^>]*>/g, "")
  )
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)

/** 只留文字和數字，用來比對某一行是不是重複商品名稱 */
const lettersOnly = (text: string) => text.toLowerCase().replace(new RegExp(SYMBOL, "gu"), "")

/** 說明裡真正在講這件商品的每一行；短說明幾乎都是免運活動，所以不看 */
const contentLines = (product: ProductText) => {
  const html = product.metadata?.description_html
  const fromEditor = typeof html === "string" ? toLines(html) : []
  const lines = fromEditor.length ? fromEditor : toLines(product.description ?? "")
  const care = lines.findIndex((line) => CARE_HEADING.test(line))
  const title = lettersOnly(product.title)
  return (care === -1 ? lines : lines.slice(0, care)).filter(
    (line) => !STOCK_OR_PROMO.test(line) && lettersOnly(line) !== title
  )
}

const truncate = (text: string, max: number) => {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : text
}

/**
 * 搜尋結果用的標題：商品名稱後面接後台「副標題」的中文。
 * 頁面、購物車和訂單只顯示商品名稱，不要拿這個去顯示。
 */
export function productSearchTitle(product: ProductText): string {
  const title = product.title.trim()
  const subtitle = product.subtitle?.trim()
  return subtitle && !title.includes(subtitle) ? `${title} ${subtitle}` : title
}

/** 同一件商品有賣套裝也有賣單件，而這個規格是單件 */
const isSinglePiece = (product: ProductText, options: string[]) =>
  !options.some((value) => value.includes(SET)) &&
  Boolean(product.options?.some((option) => option.values?.some(({ value }) => value.includes(SET))))

/**
 * Google 購物用的標題：搜尋標題後面接這個規格的選項。Google 不收裝飾符號和多餘空白，
 * 所以《品牌》換成品牌名稱，寫給客人的備註不送。單件規格不接寫著「套裝」的副標題，
 * 免得看起來像整套只賣單件的價格。單一規格的商品 options 傳空陣列。
 */
export function productShoppingTitle(product: ProductText, brand: string, options: string[]): string {
  const misleading = product.subtitle?.includes(SET) && isSinglePiece(product, options)
  const name = (misleading ? product.title.trim() : productSearchTitle(product)).replace(BRAND_MARK, `${brand} `)
  const variant = options.map((value) => value.replace(BUYER_NOTE, "").trim()).filter(Boolean).join(" / ")
  const title = variant ? `${name} - ${variant}` : name
  return truncate(title.replace(/\s+/g, " ").trim(), MAX_SHOPPING_TITLE)
}

/** 用來判斷是襯衫還是褲子的文字：單件規格看選項（例如「黑褲」），其他看商品名稱和副標題 */
export function productKindText(product: ProductText, options: string[]): string {
  return isSinglePiece(product, options) ? options.join(" ") : productSearchTitle(product)
}

/** 給搜尋引擎的說明；沒有內容時用商品名稱 */
export function productSearchText(product: ProductText, maxLength = MAX_DESCRIPTION): string {
  return truncate(contentLines(product).join(" ") || product.title.trim(), maxLength)
}

/** 說明裡寫的顏色、圖案或材質，沒寫就回傳 undefined */
export function productAttribute(product: ProductText, kind: ProductAttribute): string | undefined {
  const label = new RegExp(`(?:^|${SYMBOL})(?:${LABELS[kind]})\\s*[:：](.*)$`, "iu")
  for (const line of contentLines(product)) {
    const value = label
      .exec(line)?.[1]
      // 到「｜」或同一行的下一個「名稱：」為止
      .split(/[｜|]|\s[^\s:：｜|]{1,12}\s*[:：]/)[0]
      .trim()
    if (!value) continue
    // 圖案 Google 只收一種，照原文送；顏色和材質最多三個，用斜線分開
    const result = kind === "pattern" ? value : toList(value, kind)
    if (result) return truncate(result, MAX_ATTRIBUTE)
  }
  return undefined
}

const toList = (value: string, kind: ProductAttribute) => {
  const names = kind === "material" ? value.replace(/\d+(?:\.\d+)?\s*[%％]/g, "/") : value
  const parts = names
    .split(/[/、,，+＋&]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  return Array.from(new Set(parts)).slice(0, MAX_VALUES).join("/")
}
