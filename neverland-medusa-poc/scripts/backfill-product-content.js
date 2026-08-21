#!/usr/bin/env node
/**
 * One-time WooCommerce -> Medusa content backfill for the local POC.
 *
 * Existing Medusa products already carry metadata.wc_post_id. This script
 * enriches each of them with the original WordPress product gallery and rich
 * HTML description, so the new template never needs WooCommerce at runtime.
 */
import { execFileSync } from "node:child_process";

const MEDUSA = "http://localhost:9000";
const sql = `
  SELECT JSON_OBJECT(
    'id', p.ID,
    'content', p.post_content,
    'excerpt', p.post_excerpt,
    'thumbnail', (SELECT guid FROM ee_posts WHERE ID=(SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_thumbnail_id' LIMIT 1)),
    'gallery', COALESCE((SELECT JSON_ARRAYAGG(a.guid) FROM ee_posts a WHERE FIND_IN_SET(a.ID, (SELECT meta_value FROM ee_postmeta WHERE post_id=p.ID AND meta_key='_product_image_gallery' LIMIT 1))), JSON_ARRAY())
  )
  FROM ee_posts p WHERE p.post_type='product' AND p.post_status='publish';
`;

const rows = execFileSync("docker", [
  "exec", "neverland-poc-db-1", "mysql", "--default-character-set=utf8mb4",
  "-uneverland", "-pneverland_local_pw", "neverland", "-N", "-r", "-e", sql,
], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 })
  .trim().split("\n").filter(Boolean).map(JSON.parse);

const auth = await fetch(`${MEDUSA}/auth/user/emailpass`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "automation@neverland-migration.local", password: "MigrationBot!2026" }),
});
if (!auth.ok) throw new Error(`Medusa authentication failed (${auth.status})`);
const { token } = await auth.json();
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const medusaProducts = [];
for (let offset = 0;; offset += 100) {
  const result = await fetch(`${MEDUSA}/admin/products?limit=100&offset=${offset}&fields=id,metadata`, { headers }).then(r => r.json());
  medusaProducts.push(...(result.products || []));
  if ((result.products || []).length < 100) break;
}
const byWpId = new Map(medusaProducts.map(product => [String(product.metadata?.wc_post_id || ""), product]));

let updated = 0;
let skipped = 0;
for (const row of rows) {
  const product = byWpId.get(String(row.id));
  if (!product) { skipped++; continue; }
  const images = [...new Set([row.thumbnail, ...(row.gallery || [])].filter(Boolean))].map(url => ({ url }));
  const response = await fetch(`${MEDUSA}/admin/products/${product.id}`, {
    method: "POST", headers,
    body: JSON.stringify({
      images,
      metadata: { ...product.metadata, description_html: row.content || row.excerpt || "" },
    }),
  });
  if (!response.ok) throw new Error(`Failed product ${row.id}: ${response.status} ${await response.text()}`);
  updated++;
}
console.log(JSON.stringify({ updated, skipped, source_products: rows.length }));
