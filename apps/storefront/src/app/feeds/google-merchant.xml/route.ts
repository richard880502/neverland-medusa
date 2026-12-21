import { sdk } from "@lib/config"
import { getRegion } from "@lib/data/regions"
import { merchantGroupId, merchantItemId } from "@lib/util/merchant-item-id"
import { getRequestOrigin } from "@lib/util/site"
import { isVariantInStock } from "@lib/util/inventory"
import { isVariantPreorder, preorderAvailabilityDate } from "@lib/util/preorder"
import { getVariantOptionValue, OPTION_KINDS } from "@lib/util/variant-options"
import type { HttpTypes } from "@medusajs/types"

// 每次請求時才產生，不在 next build 時預先產生（建置機常連不到後端）。
export const dynamic = "force-dynamic"

const COUNTRY = "tw"
const CURRENCY = "TWD"
const PAGE_SIZE = 100
const FIELDS =
  "id,handle,title,description,thumbnail,+metadata,*images,*categories,*options,*options.values," +
  "*variants,*variants.calculated_price,+variants.inventory_quantity,+variants.manage_inventory," +
  "+variants.allow_backorder,+variants.metadata,*variants.images,*variants.options"

type Category = { id: string; name: string; handle: string; parent_category_id?: string | null }

const OK_HEADERS = {
  "Content-Type": "application/xml; charset=utf-8",
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
}

const esc = (value: string) =>
  value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")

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

const plainText = (html: string) =>
  decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/?(p|div|br|li|ul|ol|h[1-6]|tr)[^>]*>/gi, " ")
      .replace(/<[^>]*>/g, "")
  )
    .replace(/\s+/g, " ")
    .trim()

const truncate = (text: string, max: number) => {
  const chars = Array.from(text)
  return chars.length > max ? chars.slice(0, max).join("") : text
}

const absoluteHttps = (url?: string | null) => {
  if (!url) return undefined
  const full = url.startsWith("//") ? `https:${url}` : url
  try {
    const parsed = new URL(full)
    if (parsed.protocol === "http:" && parsed.hostname !== "localhost") parsed.protocol = "https:"
    return parsed.protocol === "https:" ? parsed.toString() : undefined
  } catch {
    return undefined
  }
}

const tag = (name: string, value?: string | number | null) =>
  value === undefined || value === null || value === "" ? "" : `<g:${name}>${esc(String(value))}</g:${name}>`

async function fetchAll<T, K extends string>(
  path: string,
  key: K,
  query: Record<string, string | number>
): Promise<T[]> {
  const all: T[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const res = await sdk.client.fetch<Record<string, unknown> & { count: number }>(path, {
      method: "GET",
      query: { ...query, limit: PAGE_SIZE, offset },
      cache: "no-store",
    })
    const items = (res[key] as T[]) ?? []
    all.push(...items)
    if (offset + PAGE_SIZE >= res.count || !items.length) return all
  }
}



function buildItem(
  product: HttpTypes.StoreProduct,
  variant: HttpTypes.StoreProductVariant,
  ctx: { origin: string; brand: string; productType: string }
): string | null {
  const cp = variant.calculated_price
  const original = cp?.original_amount ?? cp?.calculated_amount
  const calculated = cp?.calculated_amount
  if (
    cp?.currency_code?.toUpperCase() !== CURRENCY ||
    typeof original !== "number" ||
    typeof calculated !== "number" ||
    original <= 0
  ) {
    return null
  }

  const multi = (product.variants?.length ?? 0) > 1
  const optionValues = (variant.options ?? []).map((o) => o.value).filter(Boolean)
  const title = truncate(
    multi && optionValues.length ? `${product.title} - ${optionValues.join(" / ")}` : product.title,
    150
  )

  const shortHtml = product.metadata?.short_description_html
  const description = truncate(
    plainText(typeof shortHtml === "string" && shortHtml ? shortHtml : product.description ?? "") ||
      plainText(product.description ?? "") ||
      product.title,
    5000
  )

  const link = `${ctx.origin}/${COUNTRY}/products/${encodeURIComponent(product.handle)}${
    multi ? `?v_id=${encodeURIComponent(variant.id)}` : ""
  }`

  const variantImages = (variant.images ?? []).map((i) => i.url)
  const productImages = (product.images ?? []).map((i) => i.url)
  const all = [
    ...variantImages,
    product.thumbnail,
    ...productImages,
  ]
    .map(absoluteHttps)
    .filter((u): u is string => Boolean(u))
  const unique = Array.from(new Set(all))
  const [main, ...rest] = unique

  const inStock = isVariantInStock(variant)
  const preorder = inStock && isVariantPreorder(variant)



  const price = (n: number) => `${Math.round(n)} ${CURRENCY}`
  const onSale = Math.round(calculated) < Math.round(original)

  return [
    "<item>",
    tag("id", merchantItemId(variant, product)),
    multi ? tag("item_group_id", merchantGroupId(product)) : "",
    tag("title", title),
    tag("description", description),
    tag("link", link),
    tag("image_link", main),
    ...rest.slice(0, 10).map((u) => tag("additional_image_link", u)),
    tag("availability", preorder ? "backorder" : inStock ? "in_stock" : "out_of_stock"),
    preorder ? tag("availability_date", preorderAvailabilityDate()) : "",
    tag("price", price(original)),
    onSale ? tag("sale_price", price(calculated)) : "",
    tag("brand", ctx.brand),
    tag("condition", "new"),
    tag("identifier_exists", "no"),
    tag("size", getVariantOptionValue(product, variant, OPTION_KINDS.size)),
    tag("color", getVariantOptionValue(product, variant, OPTION_KINDS.color)),
    tag("product_type", ctx.productType),
    "</item>",
  ].join("")
}

export async function GET(request: Request) {
  try {
    const region = await getRegion(COUNTRY)
    if (!region) throw new Error("tw region not found")

    const [products, categories] = await Promise.all([
      fetchAll<HttpTypes.StoreProduct, "products">("/store/products", "products", {
        region_id: region.id,
        fields: FIELDS,
      }),
      fetchAll<Category, "product_categories">("/store/product-categories", "product_categories", {
        fields: "id,name,handle,parent_category_id",
      }),
    ])

    const catMap = new Map(categories.map((c) => [c.id, c]))
    const chain = (id: string): Category[] => {
      const result: Category[] = []
      const seen = new Set<string>()
      let cur = catMap.get(id)
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id)
        result.unshift(cur)
        cur = cur.parent_category_id ? catMap.get(cur.parent_category_id) : undefined
      }
      return result
    }

    const origin = getRequestOrigin(request)
    const items: string[] = []

    for (const product of products) {
      const paths = (product.categories ?? []).map((c) => chain(c.id)).filter((p) => p.length)
      const isShao = paths.some((p) =>
        p.some((c) => /^shao/i.test(c.name.trim()) || /^shao/i.test(c.handle))
      )
      const deepest = paths.sort((a, b) => b.length - a.length)[0]
      const ctx = {
        origin,
        brand: isShao ? "Shao" : "Neverland",
        productType: deepest ? deepest.map((c) => c.name).join(" > ") : "",
      }
      for (const variant of product.variants ?? []) {
        const item = buildItem(product, variant, ctx)
        if (item) items.push(item)
      }
    }

    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>` +
      `<title>Neverland</title><link>${esc(origin)}</link><description>Neverland product feed</description>` +
      items.join("\n") +
      `</channel></rss>`

    return new Response(xml, { headers: OK_HEADERS })
  } catch (error) {
    console.error("[google-merchant feed]", error)
    return new Response("Feed temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "300" },
    })
  }
}
