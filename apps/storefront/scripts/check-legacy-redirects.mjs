// Usage: node scripts/check-legacy-redirects.mjs <base-url> [--follow] [--source=https://neverland-shop.com]
//
// Reads the production WordPress sitemaps, requests every old URL path against
// <base-url> WITHOUT following redirects and reports failures:
//   - not a 301
//   - Location outside the /tw prefix
//   - (--follow) the redirect target does not return 200
// Product URLs that end up on /tw/store are reported as "unmapped" (wp_slug
// missing in Medusa). Exit code 1 if any failure.

const args = process.argv.slice(2)
const base = (args.find((a) => /^https?:/.test(a)) || "http://localhost:8000").replace(/\/$/, "")
const follow = args.includes("--follow")
const source = (
  args.find((a) => a.startsWith("--source="))?.slice(9) || "https://neverland-shop.com"
).replace(/\/$/, "")

const locs = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1])
const text = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} -> ${res.status}`)
  return res.text()
}

const sitemapUrls = locs(await text(`${source}/sitemap_index.xml`))
const pages = []
for (const sm of sitemapUrls) {
  pages.push(...locs(await text(sm)))
}

// Extra paths that are not in the sitemaps but are linked/indexed historically.
const extras = ["/cart/", "/checkout/", "/my-account/", "/my-account/orders/", "/search", "/?s=twig", "/product-category/unknown-cat/", "/product/does-not-exist/"]
const paths = [...new Set([...pages.map((u) => new URL(u).pathname + new URL(u).search), ...extras])].filter(
  (p) => p !== "/"
)

const failures = []
const unmapped = []
let ok = 0
for (const path of paths) {
  const res = await fetch(base + path, { redirect: "manual" })
  const location = res.headers.get("location")
  let problem = null
  if (res.status !== 301) {
    problem = `status ${res.status} (expected 301)`
  } else if (!location || !new URL(location, base).pathname.startsWith("/tw")) {
    problem = `bad Location ${location}`
  } else if (follow) {
    const target = await fetch(new URL(location, base), { redirect: "manual" })
    if (target.status !== 200) problem = `target ${location} -> ${target.status}`
  }
  if (problem) {
    failures.push(`${path}  ${problem}`)
  } else {
    ok++
    if (path.startsWith("/product/") && new URL(location, base).pathname === "/tw/store" && !path.includes("does-not-exist")) {
      unmapped.push(decodeURIComponent(path))
    }
    if (args.includes("--verbose")) console.log(`${decodeURIComponent(path)} -> ${decodeURIComponent(location)}`)
  }
}

console.log(`${paths.length} legacy URLs checked against ${base}: ${ok} ok, ${failures.length} failed`)
if (unmapped.length) {
  console.log(`\n${unmapped.length} product URLs fall back to /tw/store (no wp_slug / handle match):`)
  unmapped.forEach((p) => console.log("  " + p))
}
if (failures.length) {
  console.log("\nFAILURES:")
  failures.forEach((f) => console.log("  " + f))
  process.exit(1)
}
