/**
 * Check every old WordPress URL against a running storefront: each one must
 * answer with a 301 to the page the redirect maps say it belongs to.
 *
 * Usage: node scripts/check-legacy-redirects.mjs <base-url> [--follow] [--verbose]
 *
 * Node 22.18+ is required: the redirect maps are imported from a .ts file.
 *
 * Requests the old URLs against <base-url> without following redirects and
 * reports a failure when the answer is not a 301, when Location is not the
 * expected page, or with --follow when the target does not answer 200
 * directly, so only one hop is ever checked. Exits 1 when anything fails.
 * With --follow, /tw/checkout is skipped: an empty cart bounces it away.
 */

import {
  LEGACY_CATEGORY_MAP,
  LEGACY_PAGE_MAP,
  LEGACY_PRODUCT_FALLBACK,
} from "../src/lib/util/legacy-redirects.ts"

// /tw/checkout redirects to the cart page when the cart is empty, which it
// always is here, so following that target would only check the bounce.
const SKIP_FOLLOW = "/tw/checkout"

const args = process.argv.slice(2)
const found = args.find((a) => /^https?:/.test(a))
const base = (found ?? "http://localhost:8000").replace(/\/+$/, "")
const follow = args.includes("--follow")
const verbose = args.includes("--verbose")

const cases = new Map()

for (const [key, target] of Object.entries(LEGACY_PAGE_MAP)) {
  if (key !== "") cases.set(`/${key}/`, target)
}

for (const [key, handle] of Object.entries(LEGACY_CATEGORY_MAP)) {
  cases.set(
    `/product-category/${key}/`,
    `/categories/${encodeURIComponent(handle)}`
  )
}

// A product that came back wins over the map, so the target can differ.
for (const slug of Object.keys(LEGACY_PRODUCT_FALLBACK)) {
  cases.set(`/product/${encodeURIComponent(slug)}/`, null)
}

// The first two were reported as 404 by Google Search Console in December
// 2026; /login/ was found to be one too. The rest cover the URL patterns.
const HANDWRITTEN = new Map([
  ["/payment/", "/shipping"],
  ["/shop/page/5/?orderby=price", "/store"],
  ["/login/", "/account"],
  ["/shop/page/2", "/store"],
  ["/page/2/", "/store"],
  ["/?post_type=product", "/store"],
  ["/product-category/neverland/nltop/page/2/", "/categories/nl-top"],
  ["/product-category/neverland/page/3/?orderby=date", "/categories/neverland"],
  ["/product-category/unknown-cat/", "/store"],
  ["/product-category/unknown-cat/page/2/", "/store"],
  ["/product-tag/anything/page/2/", "/store"],
  ["/product/does-not-exist/", "/store"],
  ["/my-account/orders/", "/account"],
  ["/search", "/search"],
  ["/?s=twig", "/search?q=twig"],
  ["/page/2/?s=twig", "/search?q=twig"],
])

for (const [from, to] of HANDWRITTEN) cases.set(from, to)

const request = async (target) => {
  let response
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      response = await fetch(target, { redirect: "manual" })
      if (response.status < 520) return response
    } catch (error) {
      if (attempt === 3) throw error
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  return response
}

const followed = new Map()
const statusOf = async (target) => {
  if (!followed.has(target))
    followed.set(target, (await request(target)).status)
  return followed.get(target)
}

let ok = 0
const failures = []

for (const [from, expected] of cases) {
  try {
    const response = await request(`${base}${from}`)
    const location = response.headers.get("location")
    if (response.status !== 301)
      throw new Error(`expected 301, got ${response.status}`)
    if (!location) throw new Error("missing Location header")
    const target = new URL(location, base)
    const actual = target.pathname + target.search
    if (expected === null) {
      if (!target.pathname.startsWith("/tw/"))
        throw new Error(`unexpected Location ${actual}`)
    } else {
      const want = new URL(`/tw${expected}`, base)
      if (actual !== want.pathname + want.search) {
        throw new Error(
          `expected ${want.pathname + want.search}, got ${actual}`
        )
      }
    }
    if (follow && target.pathname !== SKIP_FOLLOW) {
      const status = await statusOf(target.href)
      if (status !== 200) throw new Error(`target answered ${status}`)
    }
    ok++
    if (verbose) {
      console.log(
        `${decodeURIComponent(from)} -> ${decodeURIComponent(
          expected ?? actual
        )}`
      )
    }
  } catch (error) {
    failures.push(`${from} -> ${error.message}`)
  }
}

console.log(
  `${cases.size} legacy URLs checked against ${base}: ${ok} ok, ${failures.length} failed`
)
if (failures.length > 0) {
  console.log("\nFAILURES:")
  for (const failure of failures) console.log(`  ${failure}`)
  process.exit(1)
}
