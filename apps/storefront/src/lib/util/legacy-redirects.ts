/**
 * Old WordPress/WooCommerce URLs (neverland-shop.com before the headless
 * migration) -> storefront paths. Pure and edge-safe: used by src/middleware.ts
 * and by scripts/check-legacy-redirects.mjs.
 *
 * Paths returned are WITHOUT the country prefix; the caller adds it.
 */

/** WooCommerce category slug path (decoded, lowercase) -> Medusa category handle. */
export const LEGACY_CATEGORY_MAP: Record<string, string> = {
  sale: "期間sale",
  neverland: "neverland",
  "neverland/nl-bottoms": "nl-bottoms",
  "neverland/nl-outerwears": "nl-outerwears",
  "neverland/nltop": "nl-top",
  "neverland/others": "nl-others",
  "neverland/accessory": "nl-accessory",
  "選物": "select",
  "選物/shao": "shao",
  "選物/shao-bottoms": "shao-bottoms",
  top: "top",
  bottoms: "bottoms",
  outerwears: "outerwears",
  "accessory-2": "accessory",
  "others-2": "others",
}

/**
 * Old product slugs (decoded, lowercase) with no product on this store: they
 * were sold out or taken down before the migration. Send them to the category
 * they used to be in rather than the whole shop. A product that comes back
 * with a matching wp_slug or handle still wins over this map.
 */
export const LEGACY_PRODUCT_FALLBACK: Record<string, string> = {
  "planet-cake-tee": "nl-top",
  "《neverland-》bubble-a-long-sleeves": "nl-top",
  "《neverland-》part-of-me-tee": "nl-top",
  "《neverland-》-star-energy-tee": "nl-top",
  "《neverland-》cake-loving-dog-hoodies": "nl-top",
  "neverland-》whashed-fit-tee": "nl-top",
  "《neverland-》閃亮的秘密-long-sleeves-tee": "nl-top",
  "《neverland-》1332-washed-zip-up-hoodie": "nl-outerwears",
  "《neverland-》denim-bag-rivet": "nl-accessory",
  "《neverland》two-sided-plaid-denim-bag": "nl-accessory",
  "《neverland-》denim-pant-scarf": "nl-accessory",
}

/** WordPress pages / posts (decoded, no slashes) -> storefront path. */
export const LEGACY_PAGE_MAP: Record<string, string> = {
  "": "",
  "privacy-policy": "/privacy",
  "privacy": "/privacy",
  contact: "/contact",
  refund_returns: "/returns",
  "refund-returns": "/returns",
  "terms-and-conditions": "/terms",
  shipping: "/shipping",
  payment: "/shipping",
  shop: "/store",
  "new-arrivals": "/store?sortBy=created_at",
  selection: "/categories/select",
  feature: "/store",
  "neverland-tshirt": "/store", // old blog post
  cart: "/cart",
  checkout: "/checkout",
  "my-account": "/account",
  login: "/account",
  wishlist: "/account/wishlist",
}

export type LegacyRedirect =
  | { type: "path"; path: string } // relative to the country prefix, may include ?query
  | { type: "product"; slug: string }

const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const trimSlashes = (value: string) => value.replace(/^\/+|\/+$/g, "")

// Old WordPress list URLs end in /page/N (/shop/page/5/, /page/2/). The page
// numbers do not match the new site, so drop the suffix and resolve the rest
// like page 1.
const stripPageNumber = (value: string) =>
  value.replace(/(^|\/)page\/\d+$/i, "")

export function resolveLegacyRedirect(
  pathname: string,
  searchParams: URLSearchParams
): LegacyRedirect | null {
  const decoded = safeDecode(trimSlashes(pathname))
  const path = stripPageNumber(decoded)
  const hadPage = path !== decoded
  const lower = path.toLowerCase()
  const segments = lower.split("/")
  const first = segments[0]

  // WordPress search: /?s=foo (also /search?s=foo, /?s=foo&post_type=product)
  const wpQuery = searchParams.get("s")
  if (wpQuery !== null && (path === "" || first === "search")) {
    return { type: "path", path: `/search?q=${encodeURIComponent(wpQuery)}` }
  }
  if (first === "search" && segments.length === 1 && !searchParams.get("q")) {
    return { type: "path", path: "/search" }
  }

  if (first === "product" && segments.length >= 2) {
    // keep the original casing of the slug for display, match case-insensitively later
    return { type: "product", slug: path.split("/").slice(1).join("/").toLowerCase() }
  }

  if (first === "product-category" && segments.length >= 2) {
    const key = segments.slice(1).join("/")
    const handle =
      LEGACY_CATEGORY_MAP[key] ?? undefined
    return {
      type: "path",
      path: handle ? `/categories/${encodeURIComponent(handle)}` : "/store",
    }
  }

  if (first === "my-account") {
    return { type: "path", path: "/account" }
  }

  // WordPress pages (exact match only, so real storefront paths are unaffected)
  if (segments.length === 1 && path !== "" && lower in LEGACY_PAGE_MAP) {
    return { type: "path", path: LEGACY_PAGE_MAP[lower] }
  }

  // /product-tag/... and unknown /product-category/... -> shop
  if (first === "product-tag" || first === "product-category") {
    return { type: "path", path: "/store" }
  }

  // A dropped /page/N suffix or /?post_type=product on an empty path -> shop
  if (path === "" && (hadPage || searchParams.get("post_type") === "product")) {
    return { type: "path", path: "/store" }
  }

  return null
}
