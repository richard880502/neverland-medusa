#!/usr/bin/env node
/**
 * migrate-products.js
 *
 * Phase 3 / Task F — 商品資料遷移腳本 (WooCommerce -> Medusa)
 *
 * Reads the 62 published WooCommerce products (post_type='product',
 * post_status='publish') plus their 158 product_variation children from the
 * local WordPress MySQL database, and creates matching products in Medusa
 * via the Admin API (POST /admin/products), with variants/options derived
 * from the WooCommerce variation attributes and currency selected by the
 * target environment. Set WP_MEDIA_BASE_URL when the WordPress uploads have
 * been restored on a staging domain; the imported image records then point to
 * that isolated media copy rather than the production site.
 *
 * Idempotent: before creating a product, existing Medusa products are
 * fetched once and matched by `metadata.wc_post_id` (the WooCommerce post
 * ID stashed on every product this script creates). Already-migrated
 * products are skipped on re-run rather than duplicated.
 *
 * Usage: node migrate-products.js
 * Requires: Node v25+ (top-level await, native fetch), Docker running the
 * `neverland-poc-db-1` MySQL container, and the local Medusa instance at
 * http://localhost:9000.
 */

import { spawnSync } from "node:child_process";

const MEDUSA_BASE_URL = process.env.MEDUSA_URL || "http://localhost:9000";
const AUTOMATION_EMAIL = process.env.MEDUSA_ADMIN_EMAIL || "automation@neverland-migration.local";
const AUTOMATION_PASSWORD = process.env.MEDUSA_ADMIN_PASSWORD || "MigrationBot!2026";
// Production/staging must use TWD. EUR remains the backwards-compatible
// local POC default only.
const REGION_CURRENCY = process.env.MEDUSA_CURRENCY || "eur";

const MYSQL_CONTAINER = process.env.MYSQL_CONTAINER || "neverland-poc-db-1";
const MYSQL_HOST = process.env.MYSQL_HOST;
const MYSQL_PORT = process.env.MYSQL_PORT || "3306";
const MYSQL_USER = process.env.MYSQL_USER || "neverland";
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || "neverland_local_pw";
const MYSQL_DB = process.env.MYSQL_DB || "neverland";
// The original POC database used ee_. Restored WordPress staging uses wp_.
const WP_DB_PREFIX = process.env.WP_DB_PREFIX || "ee_";
const WP_MEDIA_BASE_URL = (process.env.WP_MEDIA_BASE_URL || "").replace(/\/$/, "");
const UPDATE_EXISTING_MEDIA = process.env.MEDUSA_UPDATE_EXISTING_MEDIA === "1";

function resolveWordPressMediaUrl(url) {
  if (!url || !WP_MEDIA_BASE_URL) return url || null;
  try {
    const parsed = new URL(url);
    const uploadsIndex = parsed.pathname.indexOf("/wp-content/uploads/");
    if (uploadsIndex === -1) return url;
    return `${WP_MEDIA_BASE_URL}${parsed.pathname.slice(uploadsIndex)}`;
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------------------
// MySQL helper: runs a query against the dockerized MySQL and parses each
// output row as JSON (the query itself wraps every row in JSON_OBJECT(...)).
// This -- rather than plain TSV -- is deliberate: WooCommerce product
// descriptions (`post_content`) contain raw newlines and HTML, which would
// break naive tab/newline-delimited parsing. MySQL's JSON functions escape
// control characters for us, so each row comes back as exactly one line of
// valid JSON text. --default-character-set=utf8mb4 is required or Chinese
// text (most of this catalog's titles/descriptions/attributes) comes back
// as mangled "?" garbage -- confirmed while inspecting the data by hand.
// ---------------------------------------------------------------------------
function mysqlQueryJSON(sql) {
  sql = sql.replaceAll("ee_", WP_DB_PREFIX);
  const mysqlArgs = MYSQL_HOST
    ? [
        "run",
        "--rm",
        "-e",
        `MYSQL_PWD=${MYSQL_PASSWORD}`,
        "mariadb:11.4",
        "mariadb",
        "--protocol=tcp",
        "--connect-timeout=15",
        `-h${MYSQL_HOST}`,
        `-P${MYSQL_PORT}`,
        "--default-character-set=utf8mb4",
        `-u${MYSQL_USER}`,
        MYSQL_DB,
        "-N",
        "-r",
        "-e",
        sql,
      ]
    : [
        "exec",
        MYSQL_CONTAINER,
        "mysql",
        "--default-character-set=utf8mb4",
        `-u${MYSQL_USER}`,
        `-p${MYSQL_PASSWORD}`,
        MYSQL_DB,
        "-N",
        "-r",
        "-e",
        sql,
      ];
  const result = spawnSync("docker", mysqlArgs, {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });
  if (result.status !== 0) {
    // Do not include command arguments here: remote runs include the database
    // password via MYSQL_PWD, which must never be copied to terminal output.
    throw new Error(`Unable to read WooCommerce source database (docker exit ${result.status ?? "unknown"})`);
  }
  const out = result.stdout;
  return out
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line));
}

// ---------------------------------------------------------------------------
// Step 1: pull the 62 published products.
//
// Table/column notes (actual prefix is `ee_`, confirmed via
// `SHOW TABLES LIKE '%term%'` before writing this):
//   - ee_posts (post_type='product', post_status='publish') / ee_postmeta
//   - price meta keys: _price, _regular_price, _sale_price (strings, no
//     currency -- these are the shop's original TWD-denominated numbers;
//     see README note below on the currency assumption)
//   - SKU meta key is _sku, but see DATA QUALITY note: it is empty/absent
//     on 100% of the 62 products and all 158 variations in this dataset.
//   - main image: _thumbnail_id meta -> attachment post ID -> that
//     attachment's ee_posts.guid is the original upload URL. It is mapped to
//     WP_MEDIA_BASE_URL when a restored staging upload library is available.
//   - categories: product_cat taxonomy via
//     ee_term_relationships / ee_term_taxonomy / ee_terms.
// ---------------------------------------------------------------------------
const PRODUCTS_QUERY = `
  SELECT JSON_OBJECT(
    'id', p.ID,
    'title', p.post_title,
	'post_name', p.post_name,
    'content', p.post_content,
    'excerpt', p.post_excerpt,
    'price', (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_price' LIMIT 1),
    'regular_price', (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_regular_price' LIMIT 1),
    'sale_price', (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_sale_price' LIMIT 1),
    'sku', (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_sku' LIMIT 1),
    'thumbnail_url', (SELECT guid FROM ee_posts WHERE ID = (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_thumbnail_id' LIMIT 1)),
    'gallery_urls', (
      SELECT COALESCE(JSON_ARRAYAGG(a.guid), JSON_ARRAY())
      FROM ee_posts a
      WHERE FIND_IN_SET(a.ID, (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_product_image_gallery' LIMIT 1))
    ),
    'categories', (
      SELECT COALESCE(JSON_ARRAYAGG(t.name), JSON_ARRAY())
      FROM ee_term_relationships tr
      JOIN ee_term_taxonomy tt ON tt.term_taxonomy_id = tr.term_taxonomy_id
      JOIN ee_terms t ON t.term_id = tt.term_id
      WHERE tr.object_id = p.ID AND tt.taxonomy = 'product_cat'
    )
  ) AS row_json
  FROM ee_posts p
  WHERE p.post_type = 'product' AND p.post_status = 'publish'
  ORDER BY p.ID;
`;

// ---------------------------------------------------------------------------
// Step 2: pull all product_variation children of those 62 products (158
// total). Variation attribute values are stored as postmeta with keys like
// `attribute_pa_size` (global/taxonomy attribute -> value is a term SLUG,
// e.g. "s", "m", "xl") or `attribute_<percent-encoded-utf8-name>` for
// per-product custom attributes -- confirmed by inspecting
// `SELECT * FROM ee_postmeta WHERE post_id = 588` (a real variation) by
// hand: this dataset uses `attribute_%e5%b0%ba%e5%af%b8` (=
// decodeURIComponent -> "尺寸"/Size), `attribute_%e9%a1%8f%e8%89%b2`
// ("顏色"/Color), `attribute_%e6%a8%a3%e5%bc%8f` ("樣式"/Style), and the
// one true taxonomy attribute `attribute_pa_size`.
// ---------------------------------------------------------------------------
const VARIATIONS_QUERY = `
  SELECT JSON_OBJECT(
    'id', v.ID,
    'parent_id', v.post_parent,
    'price', (SELECT meta_value FROM ee_postmeta WHERE post_id=v.ID AND meta_key='_price' LIMIT 1),
    'regular_price', (SELECT meta_value FROM ee_postmeta WHERE post_id=v.ID AND meta_key='_regular_price' LIMIT 1),
    'sale_price', (SELECT meta_value FROM ee_postmeta WHERE post_id=v.ID AND meta_key='_sale_price' LIMIT 1),
    'sku', (SELECT meta_value FROM ee_postmeta WHERE post_id=v.ID AND meta_key='_sku' LIMIT 1),
    'attrs', (
      SELECT COALESCE(JSON_OBJECTAGG(meta_key, meta_value), JSON_OBJECT())
      FROM ee_postmeta
      WHERE post_id = v.ID AND meta_key LIKE 'attribute_%'
    )
  ) AS row_json
  FROM ee_posts v
  WHERE v.post_type = 'product_variation'
    AND v.post_parent IN (SELECT ID FROM ee_posts WHERE post_type='product' AND post_status='publish')
  ORDER BY v.post_parent, v.ID;
`;

// Taxonomy attribute term slug -> display name (e.g. pa_size: s -> S), for
// resolving `attribute_pa_size` values which are stored as slugs, not names.
const PA_TERMS_QUERY = `
  SELECT JSON_OBJECT('taxonomy', tt.taxonomy, 'slug', t.slug, 'name', t.name) AS row_json
  FROM ee_terms t
  JOIN ee_term_taxonomy tt ON tt.term_id = t.term_id
  WHERE tt.taxonomy LIKE 'pa_%';
`;

// WooCommerce's human-readable label for each global attribute taxonomy
// (e.g. attribute_name='size' -> taxonomy 'pa_size', label '尺寸').
const ATTR_LABELS_QUERY = `
  SELECT JSON_OBJECT('attribute_name', attribute_name, 'attribute_label', attribute_label) AS row_json
  FROM ee_woocommerce_attribute_taxonomies;
`;

console.log("Reading WooCommerce data from MySQL...");
const wcProducts = mysqlQueryJSON(PRODUCTS_QUERY);
const wcVariations = mysqlQueryJSON(VARIATIONS_QUERY);
const paTerms = mysqlQueryJSON(PA_TERMS_QUERY);
const attrLabels = mysqlQueryJSON(ATTR_LABELS_QUERY);
console.log(`  -> ${wcProducts.length} published products, ${wcVariations.length} variations`);

// slug lookup: paTermNameMap['pa_size']['s'] = 'S'
const paTermNameMap = {};
for (const { taxonomy, slug, name } of paTerms) {
  (paTermNameMap[taxonomy] ??= {})[slug] = name;
}
// label lookup: attrLabelMap['pa_size'] = '尺寸'
const attrLabelMap = {};
for (const { attribute_name, attribute_label } of attrLabels) {
  attrLabelMap[`pa_${attribute_name}`] = attribute_label;
}

// group variations by parent product id
const variationsByParent = new Map();
for (const v of wcVariations) {
  if (!variationsByParent.has(v.parent_id)) variationsByParent.set(v.parent_id, []);
  variationsByParent.get(v.parent_id).push(v);
}

// ---------------------------------------------------------------------------
// Attribute meta key -> { label, rawKey } decoding.
// ---------------------------------------------------------------------------
function decodeAttributeKey(metaKey) {
  const raw = metaKey.replace(/^attribute_/, "");
  if (raw.startsWith("pa_")) {
    return { taxonomy: raw, label: attrLabelMap[raw] || raw };
  }
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // malformed percent-encoding; fall back to the raw key
  }
  return { taxonomy: null, label: decoded };
}

// Normalizes a raw attribute value. DATA QUALITY NOTE: many custom
// "尺寸" (size) values in this dataset carry a trailing "*" or " *"
// (e.g. "L *", "XL*", "9*") -- looks like a merchant annotation (possibly
// "final sale" / restock marker) rather than part of the actual size, and a
// few use full-width characters (e.g. "Ｍ" instead of "M"). Both are
// stripped/normalized here so Medusa option values are clean; the
// PRODUCTION_MIGRATION_GUIDE should flag this for a human to double check
// nothing meaningful is being discarded.
function normalizeAttributeValue(taxonomy, rawValue) {
  if (taxonomy) {
    const name = paTermNameMap[taxonomy]?.[rawValue];
    if (name) return name;
    return String(rawValue).toUpperCase();
  }
  return String(rawValue)
    .normalize("NFKC")
    .trim()
    .replace(/\s*\*+\s*$/, "")
    .trim();
}

// Strips HTML tags + decodes a handful of common entities to produce a
// plain-text description (post_content here is raw WYSIWYG HTML).
function htmlToPlainText(html) {
  if (!html) return "";
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parsePrice(...candidates) {
  for (const c of candidates) {
    if (c !== null && c !== undefined && String(c).trim() !== "") {
      const n = Number(c);
      if (!Number.isNaN(n)) return n;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Medusa Admin API helpers
// ---------------------------------------------------------------------------
async function getToken() {
  const res = await fetch(`${MEDUSA_BASE_URL}/auth/user/emailpass`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: AUTOMATION_EMAIL, password: AUTOMATION_PASSWORD }),
  });
  if (!res.ok) throw new Error(`auth failed: ${res.status} ${await res.text()}`);
  const { token } = await res.json();
  return token;
}

function api(token) {
  return async function call(method, path, body) {
    const res = await fetch(`${MEDUSA_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    if (!res.ok) {
      const err = new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(json)}`);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  };
}

const token = await getToken();
const call = api(token);
console.log("Authenticated to Medusa Admin API.");

// ---------------------------------------------------------------------------
// Step 3: look up prerequisites (region, sales channel, shipping profile).
// ---------------------------------------------------------------------------
const { regions } = await call("GET", "/admin/regions?limit=100");
const region = regions.find((r) => r.currency_code === REGION_CURRENCY) || regions[0];
if (!region) throw new Error("No region found in Medusa -- expected the EUR region to already exist.");
console.log(`Using region: ${region.name} (${region.id}, ${region.currency_code})`);

const { sales_channels } = await call("GET", "/admin/sales-channels?limit=100");
let salesChannel = sales_channels.find((sc) => sc.name === "Default Sales Channel") || sales_channels[0];
if (!salesChannel) throw new Error("No sales channel found in Medusa.");
console.log(`Using sales channel: ${salesChannel.name} (${salesChannel.id})`);

let { shipping_profiles } = await call("GET", "/admin/shipping-profiles?limit=100");
let shippingProfile = shipping_profiles.find((sp) => sp.type === "default") || shipping_profiles[0];
if (!shippingProfile) {
  console.log("No shipping profile found -- creating one.");
  const created = await call("POST", "/admin/shipping-profiles", {
    name: "Default Shipping Profile",
    type: "default",
  });
  shippingProfile = created.shipping_profile;
}
console.log(`Using shipping profile: ${shippingProfile.name} (${shippingProfile.id})`);

// ---------------------------------------------------------------------------
// Step 4: category cache -- reuse existing Medusa categories by name,
// create only the ones that don't already exist (checked once up front,
// avoids duplicate creation across script re-runs).
// ---------------------------------------------------------------------------
const categoryCache = new Map(); // name -> id
{
  let offset = 0;
  while (true) {
    const { product_categories, count } = await call(
      "GET",
      `/admin/product-categories?limit=100&offset=${offset}`
    );
    for (const c of product_categories) categoryCache.set(c.name, c.id);
    offset += product_categories.length;
    if (offset >= count || product_categories.length === 0) break;
  }
}
console.log(`Loaded ${categoryCache.size} existing Medusa categories.`);

async function ensureCategory(name) {
  if (categoryCache.has(name)) return categoryCache.get(name);
  const { product_category } = await call("POST", "/admin/product-categories", {
    name,
    is_active: true,
  });
  categoryCache.set(name, product_category.id);
  console.log(`  created category "${name}" (${product_category.id})`);
  return product_category.id;
}

// ---------------------------------------------------------------------------
// Step 5: idempotency -- load existing Medusa products once, keyed by the
// WooCommerce post ID we stash in metadata.wc_post_id on every product this
// script creates. Products already migrated are skipped on re-run.
// ---------------------------------------------------------------------------
const existingByWcId = new Map();
{
  let offset = 0;
  while (true) {
    const { products, count } = await call(
      "GET",
      `/admin/products?limit=100&offset=${offset}&fields=id,title,metadata`
    );
    for (const p of products) {
      if (p.metadata?.wc_post_id) existingByWcId.set(String(p.metadata.wc_post_id), p.id);
    }
    offset += products.length;
    if (offset >= count || products.length === 0) break;
  }
}
console.log(`${existingByWcId.size} products already migrated in a previous run (will be skipped).`);

// ---------------------------------------------------------------------------
// Step 6: build + create each product.
// ---------------------------------------------------------------------------
const results = { created: 0, updatedMedia: 0, skipped: 0, failed: [] };

for (const wcProduct of wcProducts) {
  const wcId = String(wcProduct.id);
  const title = wcProduct.title?.trim() || `WooCommerce Product ${wcId}`;
  const thumbnail = resolveWordPressMediaUrl(wcProduct.thumbnail_url);
  const imageUrls = [
    ...new Set(
      [thumbnail, ...(wcProduct.gallery_urls || []).map(resolveWordPressMediaUrl)].filter(Boolean)
    ),
  ];

  if (existingByWcId.has(wcId)) {
	if (UPDATE_EXISTING_MEDIA) {
	  try {
		await call("POST", `/admin/products/${existingByWcId.get(wcId)}`, {
		  thumbnail: thumbnail || null,
		  images: imageUrls.map((url) => ({ url })),
		});
		results.updatedMedia++;
		console.log(`MEDIA [${wcId}] "${title}" -> staging uploads`);
	  } catch (err) {
		results.failed.push({ wcId, title, error: err.message });
		console.error(`FAIL  [${wcId}] "${title}" media update: ${err.message}`);
	  }
	}
    results.skipped++;
    console.log(`SKIP  [${wcId}] "${title}" -- already migrated (product ${existingByWcId.get(wcId)})`);
    continue;
  }

  try {
    const variations = variationsByParent.get(wcProduct.id) || [];
    const description = htmlToPlainText(wcProduct.content) || htmlToPlainText(wcProduct.excerpt) || null;
    // categories
    const categoryIds = [];
    for (const catName of wcProduct.categories || []) {
      categoryIds.push(await ensureCategory(catName));
    }

    // fallback product-level price (used when a variation itself has no
    // price set -- observed on a handful of variations, e.g. WC post 1811/
    // 1812 under parent 1802, which have blank _price/_sale_price but the
    // parent product 1802 has _price=1180).
    const productLevelPrice = parsePrice(wcProduct.price, wcProduct.sale_price, wcProduct.regular_price);

    let options = [];
    let variants = [];

    if (variations.length === 0) {
      // Simple product: single default variant.
      const price = productLevelPrice ?? 0;
      if (productLevelPrice === null) {
        console.warn(`  WARN  [${wcId}] "${title}" has no usable price -- defaulting variant price to 0`);
      }
      options = [{ title: "Default option", values: ["Default variant"] }];
      variants = [
        {
          title: "Default variant",
          sku: wcProduct.sku?.trim() || `WC-${wcId}`,
          options: { "Default option": "Default variant" },
          prices: [{ currency_code: REGION_CURRENCY, amount: price }],
          manage_inventory: false,
        },
      ];
    } else {
      // Variable product: derive option titles from the union of attribute
      // keys used across this product's variations, grouped by decoded
      // label (so e.g. two variations both using `attribute_pa_size`
      // collapse into one "尺寸"/Size option instead of duplicating).
      const optionLabelOrder = [];
      const optionValuesByLabel = new Map(); // label -> Set(values)
      const perVariantValues = []; // [{ variationRow, valuesByLabel: Map(label->value) }]

      for (const v of variations) {
        const valuesByLabel = new Map();
        for (const [metaKey, rawValue] of Object.entries(v.attrs || {})) {
          if (rawValue === null || String(rawValue).trim() === "") continue;
          const { taxonomy, label } = decodeAttributeKey(metaKey);
          const value = normalizeAttributeValue(taxonomy, rawValue);
          if (!value) continue;
          valuesByLabel.set(label, value);
          if (!optionValuesByLabel.has(label)) {
            optionValuesByLabel.set(label, new Set());
            optionLabelOrder.push(label);
          }
          optionValuesByLabel.get(label).add(value);
        }
        perVariantValues.push({ v, valuesByLabel });
      }

      if (optionLabelOrder.length === 0) {
        // Variations exist but none carried a usable attribute value
        // (seen on a couple of malformed rows) -- fall back to a single
        // synthetic option so Medusa still accepts the product.
        optionLabelOrder.push("Variant");
      }

      options = optionLabelOrder.map((label) => ({
        title: label,
        values: [...(optionValuesByLabel.get(label) || new Set(["Default"]))],
      }));

      variants = perVariantValues.map(({ v, valuesByLabel }, idx) => {
        const optionMap = {};
        for (const label of optionLabelOrder) {
          optionMap[label] = valuesByLabel.get(label) || optionValuesByLabel.get(label)?.values().next().value || "Default";
        }
        const price = parsePrice(v.price, v.sale_price, v.regular_price) ?? productLevelPrice;
        if (price === null) {
          console.warn(`  WARN  [${wcId}] variation ${v.id} has no usable price -- defaulting to 0`);
        }
        return {
          title: Object.values(optionMap).join(" / ") || `Variant ${idx + 1}`,
          sku: v.sku?.trim() || `WC-${v.id}`,
          options: optionMap,
          prices: [{ currency_code: REGION_CURRENCY, amount: price ?? 0 }],
          manage_inventory: false,
        };
      });
    }

    const payload = {
      title,
      description,
      status: "published",
      shipping_profile_id: shippingProfile.id,
      sales_channels: [{ id: salesChannel.id }],
      categories: categoryIds.map((id) => ({ id })),
      thumbnail: thumbnail || undefined,
      images: imageUrls.map((url) => ({ url })),
      metadata: {
        wc_post_id: wcProduct.id,
		wp_slug: wcProduct.post_name || "",
        source: "woocommerce-migration",
        // Keep the editorial HTML separately from Medusa's plain-text
        // description so the Elementor template can reproduce tables,
        // headings and line breaks without treating WordPress as runtime
        // data source.
        description_html: wcProduct.content || wcProduct.excerpt || "",
      },
      options,
      variants,
    };

    const { product } = await call("POST", "/admin/products", payload);
    results.created++;
    console.log(
      `OK    [${wcId}] "${title}" -> ${product.id} (${variants.length} variant${variants.length === 1 ? "" : "s"})`
    );
  } catch (err) {
    results.failed.push({ wcId, title, error: err.message });
    console.error(`FAIL  [${wcId}] "${title}": ${err.message}`);
  }
}

console.log("\n=== Migration summary ===");
console.log(`Created: ${results.created}`);
console.log(`Media URLs updated: ${results.updatedMedia}`);
console.log(`Skipped (already migrated): ${results.skipped}`);
console.log(`Failed: ${results.failed.length}`);
if (results.failed.length > 0) {
  for (const f of results.failed) {
    console.log(`  - [${f.wcId}] "${f.title}": ${f.error}`);
  }
}
