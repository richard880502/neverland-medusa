#!/usr/bin/env node
/**
 * migrate-orders-sample.js
 *
 * Phase 3 / Task J — 歷史訂單遷移可行性驗證 (historical order migration
 * FEASIBILITY SPIKE, not a bulk migration).
 *
 * SCOPE: this script picks a small, hardcoded sample of 5 real "completed"
 * WooCommerce orders (out of 49 total / 35 completed) and attempts to
 * recreate each one in Medusa using ONLY the official Admin API's
 * draft-order flow:
 *
 *   POST /admin/draft-orders                          (create)
 *   POST /admin/draft-orders/{id}/convert-to-order     (finalize)
 *
 * It deliberately does NOT touch the Medusa Postgres database directly.
 * That direct-DB route is the only way to preserve the original order
 * creation date, but it was explicitly ruled out for this spike as
 * higher-risk (see docs/PRODUCTION_MIGRATION_GUIDE.md and the plan this
 * task came from). This script exists to answer one question: "does the
 * official API route work well enough, at what cost, for the remaining 44
 * orders?" — not to actually migrate all of them.
 *
 * KNOWN, EXPECTED LIMITATION (confirmed empirically by this script, see
 * the final report table): the resulting Medusa order's `created_at` is
 * always "now" (migration run time), never the original WooCommerce order
 * date. The true original date is preserved informally in
 * `order.metadata.original_wc_date` instead — see CONFIRM step below.
 *
 * ENVIRONMENT PREREQUISITE THIS SCRIPT DISCOVERED AND HANDLES:
 * the local Medusa store only ships with EUR/USD supported currencies and
 * a single "Europe" (EUR) region out of the box. All 49 WooCommerce orders
 * are in TWD. Without a TWD-capable region, draft-order creation is
 * impossible (region_id is a required field, and its currency must match
 * the order). This script is idempotent about that: it checks for an
 * existing TWD region first and only creates one
 * (name: "Taiwan", currency: twd, country: tw) if missing, and only adds
 * "twd" to the store's supported_currencies if not already present.
 *
 * PRODUCT AVAILABILITY: a separate, parallel task (Task F) is migrating
 * the real WooCommerce product catalog into this same Medusa instance.
 * Depending on timing, some/all of the products referenced by these 5
 * orders may not exist in Medusa yet. This script looks up each line
 * item's product by title (falling back to a normalized/loose match) via
 * GET /admin/products?q=..., and if a match can't be found, marks that
 * ENTIRE order "blocked_on_product_migration" rather than inventing a
 * placeholder product or fake price. This is expected to happen if this
 * script is run before Task F finishes.
 *
 * Idempotency note: unlike migrate-members.js (which upserts by email),
 * re-running this script WILL create additional draft orders/orders each
 * time for whichever of the 5 sample orders were not already blocked --
 * that's intentional for a "try it and see" feasibility spike (so you can
 * re-run once product data lands), but it means don't run this in a loop
 * against a real store.
 *
 * Usage: node migrate-orders-sample.js
 * Requires: Node v20+ (native fetch), Docker running the
 * `neverland-poc-db-1` MySQL container, and the local Medusa instance at
 * http://localhost:9000.
 */

import { execFileSync } from "node:child_process";

const MEDUSA_BASE_URL = "http://localhost:9000";
const AUTOMATION_EMAIL = "automation@neverland-migration.local";
const AUTOMATION_PASSWORD = "MigrationBot!2026";

const MYSQL_CONTAINER = "neverland-poc-db-1";
const MYSQL_USER = "neverland";
const MYSQL_PASSWORD = "neverland_local_pw";
const MYSQL_DB = "neverland";

// The 5 sample completed order IDs (ee_wc_orders.id), hand-picked because
// they are single-line-item orders whose referenced product/variation
// rows still exist in ee_posts (several OTHER completed orders, e.g.
// #1330 and one line of #1333, reference product/variation post IDs that
// have since been hard-deleted from WordPress entirely -- a real data
// quality issue in the source data, noted in the final report, and a
// reason those orders were NOT picked for this sample).
const SAMPLE_ORDER_IDS = [1354, 1406, 1733, 1752, 1771];

// ---------------------------------------------------------------------------
// Step 0: small helper to run a SQL query against the dockerized MySQL and
// get back TSV rows (no header, tab-separated), decoded as utf8mb4 so the
// Chinese product/address text comes back correctly instead of mangled
// "????" (a plain-CLI charset-display issue, not a real data problem).
// ---------------------------------------------------------------------------
function mysqlQuery(sql) {
  const out = execFileSync(
    "docker",
    [
      "exec",
      MYSQL_CONTAINER,
      "mysql",
      "--default-character-set=utf8mb4",
      `-u${MYSQL_USER}`,
      `-p${MYSQL_PASSWORD}`,
      MYSQL_DB,
      "-N", // skip column header
      "-e",
      sql,
    ],
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );
  return out
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));
}

function nullify(v) {
  return v === "NULL" || v === undefined ? null : v;
}

// ---------------------------------------------------------------------------
// Step 1: read the 5 sample orders + their line items + billing/shipping
// addresses straight from WooCommerce's HPOS tables.
// ---------------------------------------------------------------------------
function loadOrder(orderId) {
  const orderRows = mysqlQuery(`
    SELECT id, status, currency, total_amount, tax_amount, billing_email,
           date_created_gmt, payment_method_title
    FROM ee_wc_orders WHERE id = ${orderId};
  `);
  if (orderRows.length === 0) {
    throw new Error(`Order ${orderId} not found in ee_wc_orders`);
  }
  const [id, status, currency, total_amount, tax_amount, billing_email, date_created_gmt, payment_method_title] =
    orderRows[0];

  const addressRows = mysqlQuery(`
    SELECT address_type, first_name, last_name, address_1, city, state,
           postcode, country, email, phone
    FROM ee_wc_order_addresses WHERE order_id = ${orderId};
  `);
  const addresses = {};
  for (const row of addressRows) {
    const [address_type, first_name, last_name, address_1, city, state, postcode, country, email, phone] = row;
    addresses[address_type] = {
      first_name: nullify(first_name),
      last_name: nullify(last_name),
      address_1: nullify(address_1),
      city: nullify(city),
      state: nullify(state),
      postcode: nullify(postcode),
      country: nullify(country),
      email: nullify(email),
      phone: nullify(phone),
    };
  }

  // Line items: join product_lookup (qty / revenue) with the variation's
  // post title + its parent product's post title (parent title is what we
  // match against Medusa product titles; the variation title carries the
  // WooCommerce-side size/color option text for our own logging).
  const itemRows = mysqlQuery(`
    SELECT pl.order_item_id, pl.product_id, pl.variation_id, pl.product_qty,
           pl.product_gross_revenue, v.post_title AS variation_title,
           p.post_title AS parent_title
    FROM ee_wc_order_product_lookup pl
    LEFT JOIN ee_posts v ON v.ID = pl.variation_id
    LEFT JOIN ee_posts p ON p.ID = pl.product_id
    WHERE pl.order_id = ${orderId};
  `);
  const items = itemRows.map((row) => {
    const [order_item_id, product_id, variation_id, product_qty, product_gross_revenue, variation_title, parent_title] =
      row;
    return {
      wc_order_item_id: order_item_id,
      wc_product_id: product_id,
      wc_variation_id: variation_id,
      qty: Number(product_qty),
      gross_revenue: Number(product_gross_revenue),
      variation_title: nullify(variation_title),
      parent_title: nullify(parent_title),
    };
  });

  return {
    wc_order_id: Number(id),
    status,
    currency,
    total_amount: Number(total_amount),
    tax_amount: Number(tax_amount),
    billing_email,
    date_created_gmt, // e.g. "2025-06-05 09:23:35" (server-local string, treated as UTC/GMT per column name)
    payment_method_title,
    billing: addresses.billing || null,
    shipping: addresses.shipping || null,
    items,
  };
}

// ---------------------------------------------------------------------------
// Step 2: Medusa Admin API helpers.
// ---------------------------------------------------------------------------
async function getAuthToken() {
  const res = await fetch(`${MEDUSA_BASE_URL}/auth/user/emailpass`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: AUTOMATION_EMAIL, password: AUTOMATION_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Auth failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.token;
}

async function medusaFetch(token, path, options = {}) {
  const res = await fetch(`${MEDUSA_BASE_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`${options.method || "GET"} ${path} -> ${res.status}: ${text}`);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  return json;
}

// Ensure a TWD-capable region exists (create if missing). Idempotent.
async function ensureTwdRegion(token) {
  const existing = await medusaFetch(token, "/admin/regions?currency_code=twd&limit=1");
  if (existing.regions && existing.regions.length > 0) {
    return existing.regions[0];
  }
  console.log('No TWD region found - creating one ("Taiwan", currency=twd, country=tw)...');
  const created = await medusaFetch(token, "/admin/regions", {
    method: "POST",
    body: JSON.stringify({ name: "Taiwan", currency_code: "twd", countries: ["tw"], automatic_taxes: false }),
  });
  return created.region;
}

// Ensure the store's supported_currencies includes twd. Idempotent.
async function ensureTwdStoreCurrency(token) {
  const { stores } = await medusaFetch(token, "/admin/stores?limit=1");
  const store = stores[0];
  const already = store.supported_currencies.some((c) => c.currency_code === "twd");
  if (already) {
    return store;
  }
  console.log("Store does not support twd yet - adding it to supported_currencies...");
  const payload = {
    supported_currencies: [
      ...store.supported_currencies.map((c) => ({ currency_code: c.currency_code, is_default: c.is_default })),
      { currency_code: "twd", is_default: false },
    ],
  };
  const updated = await medusaFetch(token, `/admin/stores/${store.id}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return updated.store;
}

// Look up a Medusa product/variant for a WooCommerce line item.
//
// PRIMARY strategy: Task F's product migration (run in parallel with this
// script) turned out to set each Medusa variant's SKU to `WC-{wc_variation_id}`
// (e.g. WooCommerce variation post 1349 -> Medusa variant sku "WC-1349").
// That is a deterministic 1:1 key we already have from ee_wc_order_product_lookup,
// so /admin/product-variants?sku=WC-{id} is tried FIRST and, when it hits,
// is unambiguous - no title/option-string guessing needed.
//
// FALLBACK strategy (used only if no SKU match, e.g. a different SKU
// convention or a variant created without one): loose product-title
// match + best-effort matching of the variant's "Size / Color"-style
// title against the option text embedded in the WooCommerce line item
// name. This fallback is intentionally conservative: Medusa variant
// titles use "L / 棗紅" (slash-separated) while WooCommerce's line item
// name uses "L, 棗紅" (comma-separated) - different formats - so this
// path is a genuine mapping-ambiguity risk, and is exactly why per-order
// review matters if the SKU convention isn't guaranteed everywhere.
async function findMatchingVariant(token, wcItem) {
  if (!wcItem.parent_title) {
    return { match: null, reason: "source WooCommerce product/variation post no longer exists (deleted)" };
  }

  if (wcItem.wc_variation_id && Number(wcItem.wc_variation_id) !== 0) {
    const sku = `WC-${wcItem.wc_variation_id}`;
    const skuResult = await medusaFetch(
      token,
      `/admin/product-variants?sku=${encodeURIComponent(sku)}&limit=1&fields=id,sku,title,*product`
    );
    if (skuResult.variants && skuResult.variants.length > 0) {
      const variant = skuResult.variants[0];
      return { match: { product: variant.product, variant }, reason: null };
    }
  }

  const { products } = await medusaFetch(
    token,
    `/admin/products?q=${encodeURIComponent(wcItem.parent_title)}&limit=5&fields=id,title,*variants`
  );
  if (!products || products.length === 0) {
    return { match: null, reason: `no Medusa product found matching title "${wcItem.parent_title}"` };
  }
  const product = products[0];
  if (!product.variants || product.variants.length === 0) {
    return { match: null, reason: `Medusa product "${product.title}" has no variants` };
  }
  // wcItem.variation_title looks like: "《NEVERLAND 》1332 LS SHIRTS... - L, 棗紅"
  // The part after " - " is the WooCommerce option string (e.g. "L, 棗紅"),
  // comma-separated; Medusa's variant.title for the same option combo comes
  // back slash-separated (e.g. "L / 棗紅"). Normalize both to the same
  // separator/spacing and require an EXACT match after normalizing -
  // substring/`.includes()` matching was tried first and is UNSAFE here:
  // e.g. WooCommerce option "XL" would substring-match a Medusa variant
  // titled "L" (since "XL".includes("L")), silently picking the wrong
  // variant. This exact bug was caught and fixed during this feasibility
  // spike (see report) - it's flagged in the final writeup as a concrete
  // "mapping ambiguity" risk of the title/option fallback path, and why
  // the SKU-based primary path above should be preferred whenever available.
  const normalize = (s) => s.split(",").map((p) => p.trim()).join(" / ").toLowerCase();
  const optionPart = wcItem.variation_title && wcItem.variation_title.includes(" - ")
    ? normalize(wcItem.variation_title.split(" - ").slice(1).join(" - ").trim())
    : null;
  let variant = null;
  if (optionPart) {
    variant = product.variants.find((v) => v.title && v.title.trim().toLowerCase() === optionPart);
  }
  if (!variant && product.variants.length === 1) {
    variant = product.variants[0];
  }
  if (!variant) {
    return {
      match: null,
      reason: `Medusa product "${product.title}" found, but no variant matched WooCommerce option "${optionPart}" (${product.variants.length} variants available) — mapping ambiguity`,
    };
  }
  return { match: { product, variant }, reason: null };
}

function splitName(fullName) {
  const name = (fullName || "").trim();
  if (!name) return { first_name: null, last_name: null };
  // Chinese names in this dataset are stored whole in first_name with
  // last_name NULL at the source already; keep as-is rather than guessing
  // a surname/given-name split.
  return { first_name: name, last_name: null };
}

function toAddressPayload(addr) {
  if (!addr) return undefined;
  const { first_name, last_name } = splitName(addr.first_name); // source already put full name in first_name
  return {
    first_name,
    last_name,
    phone: addr.phone || undefined,
    address_1: addr.address_1 || undefined,
    city: addr.city || undefined,
    province: addr.state || undefined,
    postal_code: addr.postcode || undefined,
    country_code: (addr.country || "tw").toLowerCase(),
  };
}

// Convert a "YYYY-MM-DD HH:MM:SS" GMT string from WooCommerce into ISO 8601.
function wcDateToIso(wcDate) {
  if (!wcDate) return null;
  return wcDate.replace(" ", "T") + "Z";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Task J: historical order migration feasibility spike ===");
  console.log(`Sample: ${SAMPLE_ORDER_IDS.length} orders out of 35 completed / 49 total.\n`);

  const token = await getAuthToken();
  const region = await ensureTwdRegion(token);
  await ensureTwdStoreCurrency(token);
  console.log(`Using region: ${region.name} (${region.id}), currency=${region.currency_code}\n`);

  const results = [];

  for (const orderId of SAMPLE_ORDER_IDS) {
    console.log(`--- WooCommerce order #${orderId} ---`);
    const wcOrder = loadOrder(orderId);
    console.log(
      `  ${wcOrder.currency} ${wcOrder.total_amount} | ${wcOrder.billing_email} | created ${wcOrder.date_created_gmt} | ${wcOrder.items.length} item(s)`
    );

    // Resolve every line item to a Medusa variant first. If ANY item can't
    // be resolved, the whole order is blocked (no partial/fake orders).
    const resolvedItems = [];
    let blockedReason = null;
    for (const wcItem of wcOrder.items) {
      const { match, reason } = await findMatchingVariant(token, wcItem);
      if (!match) {
        blockedReason = `item "${wcItem.parent_title || `product_id=${wcItem.wc_product_id}`}" (variation "${wcItem.variation_title || wcItem.wc_variation_id}"): ${reason}`;
        break;
      }
      resolvedItems.push({ wcItem, ...match });
    }

    if (blockedReason) {
      console.log(`  BLOCKED: ${blockedReason}\n`);
      results.push({ wc_order_id: orderId, status: "blocked", reason: blockedReason });
      continue;
    }

    // Build draft-order payload.
    const items = resolvedItems.map(({ wcItem, variant }) => ({
      variant_id: variant.id,
      quantity: wcItem.qty,
      // Medusa v2 stores amounts as major currency units already (same
      // convention WooCommerce uses for total_amount/gross_revenue here),
      // so no /100 or *100 conversion is needed - confirmed against a live
      // product's price payload before writing this script.
      unit_price: wcItem.gross_revenue / wcItem.qty,
    }));

    const draftPayload = {
      email: wcOrder.billing_email,
      region_id: region.id,
      currency_code: "twd",
      billing_address: toAddressPayload(wcOrder.billing),
      shipping_address: toAddressPayload(wcOrder.shipping) || toAddressPayload(wcOrder.billing),
      items,
      metadata: {
        source: "woocommerce_migration_feasibility_spike",
        wc_order_id: wcOrder.wc_order_id,
        original_wc_date: wcDateToIso(wcOrder.date_created_gmt),
        wc_total_amount: wcOrder.total_amount,
        wc_currency: wcOrder.currency,
        wc_payment_method: wcOrder.payment_method_title,
      },
    };

    let draft;
    try {
      const created = await medusaFetch(token, "/admin/draft-orders", {
        method: "POST",
        body: JSON.stringify(draftPayload),
      });
      draft = created.draft_order;
    } catch (err) {
      console.log(`  FAILED to create draft order: ${err.message}\n`);
      results.push({ wc_order_id: orderId, status: "failed_draft_create", reason: err.message });
      continue;
    }

    console.log(`  Draft order created: ${draft.id} (created_at=${draft.created_at})`);

    let order;
    try {
      const converted = await medusaFetch(token, `/admin/draft-orders/${draft.id}/convert-to-order`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      order = converted.order;
    } catch (err) {
      console.log(`  FAILED to convert draft order to order: ${err.message}\n`);
      results.push({ wc_order_id: orderId, status: "failed_convert", draft_id: draft.id, reason: err.message });
      continue;
    }

    // Re-fetch with explicit fields - the convert-to-order response has
    // some fields (email, currency_code) come back null unless refetched.
    const fetched = await medusaFetch(
      token,
      `/admin/orders/${order.id}?fields=id,display_id,status,email,currency_code,total,created_at,metadata,*items`
    );
    const finalOrder = fetched.order;

    const totalsMatch = Math.abs(Number(finalOrder.total) - wcOrder.total_amount) < 0.01;

    console.log(`  Converted to order: ${finalOrder.id} (display_id=${finalOrder.display_id})`);
    console.log(`  Medusa created_at (migration run time): ${finalOrder.created_at}`);
    console.log(`  metadata.original_wc_date (preserved):  ${finalOrder.metadata.original_wc_date}`);
    console.log(
      `  Total check: WooCommerce=${wcOrder.currency} ${wcOrder.total_amount} vs Medusa=${finalOrder.currency_code} ${finalOrder.total} -> ${totalsMatch ? "MATCH" : "MISMATCH"}\n`
    );

    results.push({
      wc_order_id: orderId,
      status: "migrated",
      medusa_order_id: finalOrder.id,
      medusa_display_id: finalOrder.display_id,
      medusa_created_at: finalOrder.created_at,
      original_wc_date_in_metadata: finalOrder.metadata.original_wc_date,
      wc_total: `${wcOrder.currency} ${wcOrder.total_amount}`,
      medusa_total: `${finalOrder.currency_code} ${finalOrder.total}`,
      totals_match: totalsMatch,
    });
  }

  console.log("=== SUMMARY ===");
  console.table(results);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
