#!/usr/bin/env node

const MEDUSA_URL = process.env.MEDUSA_URL || "http://localhost:9000"
const email = process.env.MEDUSA_ADMIN_EMAIL
const password = process.env.MEDUSA_ADMIN_PASSWORD
if (!email || !password) throw new Error("MEDUSA_ADMIN_EMAIL and MEDUSA_ADMIN_PASSWORD are required")

const login = await fetch(`${MEDUSA_URL}/auth/user/emailpass`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
})
if (!login.ok) throw new Error(`Medusa admin login failed (${login.status})`)
const { token } = await login.json()
const headers = { Authorization: `Bearer ${token}` }

const products = []
for (let offset = 0; ; offset += 100) {
  const response = await fetch(
    `${MEDUSA_URL}/admin/products?limit=100&offset=${offset}&fields=id,title,metadata,thumbnail,images,*variants`,
    { headers }
  )
  if (!response.ok) throw new Error(`Could not load products (${response.status})`)
  const page = await response.json()
  products.push(...page.products)
  if (products.length >= page.count || page.products.length === 0) break
}

const migrated = products.filter((product) => product.metadata?.source === "woocommerce-migration")
const variants = migrated.flatMap((product) => product.variants || [])
const missingTwd = variants.filter(
  (variant) => !(variant.prices || []).some((price) => price.currency_code === "twd")
)
const missingMedia = migrated.filter((product) => !product.thumbnail || !(product.images || []).length)
const missingContent = migrated.filter((product) => !product.metadata?.description_html)

console.log(JSON.stringify({
  migrated_products: migrated.length,
  migrated_variants: variants.length,
  variants_missing_twd_price: missingTwd.length,
  products_missing_media: missingMedia.length,
  products_missing_rich_content: missingContent.length,
}, null, 2))

if (migrated.length !== 63 || missingTwd.length || missingMedia.length) process.exit(1)
